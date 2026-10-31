import {Region} from '../territories/models.js';
import {lockSeats} from '../licensing/service.js';
import { assertAccountReady } from '../../infrastructure/account-gate.js';
import { AdministrationAudit } from './models.js';
import mongoose from 'mongoose';
import type {AccessContext} from '../../../../../packages/contracts/src/index.js';
import {profileDescriptions,profileDefinitions,profileKeys,type ProfileKey} from '../../../../../packages/contracts/src/profiles.js';
import {User,Tenant,Company,Membership,Role,Session} from '../identity/models.js';
import {hashPassword} from '../identity/security.js';
import {createUserInput,updateUserInput} from './input.js';
import {canHaveManyBranches} from '../../../../../packages/contracts/src/branches.js';
/** Employees work in one branch; only managers/supervisors/direction/administrators may see several, and only they may get the consolidated view. */
function branchRules(profileKey:string,companyIds:readonly string[],consolidatedView:boolean){if(!canHaveManyBranches(profileKey)&&(companyIds.length>1||consolidatedView))throw new AdministrationInputError();}
export class AdministrationDenied extends Error {}
export class AdministrationConflict extends Error {}
export class AdministrationInputError extends Error {}
async function check(context:AccessContext){
  assertAccountReady(context);
  if(!context.permissions.includes('user:manage')||!context.permissions.includes('role:manage'))throw new AdministrationDenied();
  const [tenant,membership]=await Promise.all([Tenant.findOne({_id:context.tenantId,active:true}),Membership.findOne({tenantId:context.tenantId,userId:context.userId,active:true})]);
  if(!tenant||!membership)throw new AdministrationDenied();
  return tenant;
}
async function ensureProfiles(tenantId:string,session:mongoose.ClientSession){
  const profiles=[];
  for(const key of profileKeys){
    const definition=profileDefinitions[key],name=key==='tenant_admin'?'Administrador':definition.name;
    profiles.push(await Role.findOneAndUpdate({tenantId,name},{$set:{key,permissions:[...definition.permissions]}},{upsert:true,new:true,runValidators:true,session}));
  }
  return profiles;
}
async function validateTeam(context:AccessContext,profileKey:ProfileKey,userIds:readonly string[],companyIds:readonly string[],session:mongoose.ClientSession){
  if(profileKey!=='supervisor'&&userIds.length)throw new AdministrationInputError();
  if(!userIds.length)return;
  const sellerRoles=await Role.find({tenantId:context.tenantId,key:'seller'}).session(session).select('_id');
  const members=await Membership.find({tenantId:context.tenantId,active:true,userId:{$in:userIds},roleIds:{$in:sellerRoles.map(role=>role._id)}}).session(session);
  const users=await User.countDocuments({_id:{$in:userIds},active:true}).session(session);
  if(members.length!==userIds.length||users!==userIds.length||members.some(member=>member.companyIds.some(id=>!companyIds.includes(String(id)))))throw new AdministrationInputError();
}
async function assignment(context:AccessContext,userId:string,profileKey:ProfileKey,companies:string[],regionIds:string[],supervisorId:string|null,team:string[],session:mongoose.ClientSession){
 const regional=['seller','supervisor','technician','technical_coordinator'].includes(profileKey);
 if(!regional&&(regionIds.length||supervisorId))throw new AdministrationInputError();
 if(['supervisor','technical_coordinator'].includes(profileKey)&&supervisorId)throw new AdministrationInputError();
 if(await Region.countDocuments({tenantId:context.tenantId,companyId:{$in:companies},_id:{$in:regionIds},active:true}).session(session)!==regionIds.length)throw new AdministrationInputError();
 if(supervisorId){if(userId===supervisorId)throw new AdministrationInputError();const roles=await Role.find({tenantId:context.tenantId,key:{$in:profileKey==='technician'?['supervisor','technical_coordinator']:['supervisor']}}).session(session);const parent=await Membership.findOne({tenantId:context.tenantId,userId:supervisorId,active:true,roleIds:{$in:roles.map(role=>role._id)}}).session(session);if(!parent||companies.some(id=>!parent.companyIds.some(value=>String(value)===id))||regionIds.some(id=>!parent.regionIds.some(value=>String(value)===id))||!await User.exists({_id:supervisorId,active:true}).session(session))throw new AdministrationInputError();}
 if(['supervisor','technical_coordinator'].includes(profileKey)){
  const children=await Membership.find({tenantId:context.tenantId,active:true,$or:[{supervisorId:userId},{userId:{$in:team}}]}).session(session);
  for(const child of children)if((team.includes(String(child.userId))||String(child.supervisorId)===userId&&!child.roleIds.length)&&child.regionIds.some(id=>!regionIds.includes(String(id))))throw new AdministrationInputError();
  // Existing technicians remain assigned; removing a region must not silently widen or break supervision.
  const technicalRole=await Role.findOne({tenantId:context.tenantId,key:'technician'}).session(session);
  for(const child of children)if(String(child.supervisorId)===userId&&technicalRole&&child.roleIds.some(id=>String(id)===String(technicalRole._id))&&child.regionIds.some(id=>!regionIds.includes(String(id))))throw new AdministrationInputError();
 }
 await Membership.updateMany({tenantId:context.tenantId,supervisedUserIds:userId},{$pull:{supervisedUserIds:userId}},{session});
 if(!['supervisor','technical_coordinator'].includes(profileKey))await Membership.updateMany({tenantId:context.tenantId,supervisorId:userId},{$set:{supervisorId:null},$inc:{adminVersion:1}},{session});
 else{
  await Membership.updateMany({tenantId:context.tenantId,supervisorId:userId,userId:{$nin:team},roleIds:{$in:(await Role.find({tenantId:context.tenantId,key:'seller'}).session(session)).map(row=>row._id)}},{$set:{supervisorId:null},$inc:{adminVersion:1}},{session});
  for(const sellerId of team){await Membership.updateMany({tenantId:context.tenantId,userId:{$ne:userId},supervisedUserIds:sellerId},{$pull:{supervisedUserIds:sellerId},$inc:{adminVersion:1}},{session});await Membership.updateOne({tenantId:context.tenantId,userId:sellerId},{$set:{supervisorId:userId},$inc:{adminVersion:1}},{session});}
 }
 if(profileKey==='seller'&&supervisorId)await Membership.updateOne({tenantId:context.tenantId,userId:supervisorId},{$addToSet:{supervisedUserIds:userId},$inc:{adminVersion:1}},{session});
 return {regionIds,supervisorId};
}
export const administrationService={
  async list(context:AccessContext){
    const tenant=await check(context);
    const memberships=await Membership.find({tenantId:context.tenantId}).sort({createdAt:1}).limit(500);
    const rows=[];
    for(const member of memberships){
      if(member.companyIds.some(id=>!context.companyIds.includes(String(id))))continue;
      const [user,roles]=await Promise.all([User.findById(member.userId).select('name email active mustChangePassword'),Role.find({tenantId:context.tenantId,_id:{$in:member.roleIds}})]);
      if(!user)continue;
      const key=roles.find(role=>role.key)?.key ?? (String(tenant.primaryAdminId)===String(user._id)?'tenant_admin':null);
      rows.push({id:String(user._id),name:user.name,email:user.email,active:member.active&&user.active,profileKey:key,profileName:key?profileDefinitions[key].name:roles.map(role=>role.name).join(', '),companyIds:member.companyIds.map(String),supervisedUserIds:member.supervisedUserIds.map(String),regionIds:member.regionIds.map(String),supervisorId:member.supervisorId?String(member.supervisorId):null,consolidatedView:Boolean(member.consolidatedView),version:member.adminVersion,mustChangePassword:user.mustChangePassword,protected:String(user._id)===context.userId||String(user._id)===String(tenant.primaryAdminId)});
    }
    const regions=await Region.find({tenantId:context.tenantId,companyId:{$in:context.companyIds},active:true}).select('name companyId').sort({name:1}).limit(1000);
    return {regions:regions.map(row=>({id:String(row._id),name:row.name,companyId:String(row.companyId)})),items:rows,profiles:profileKeys.map(key=>({key,...profileDefinitions[key],description:profileDescriptions[key]}))};
  },
  async create(context:AccessContext,raw:unknown){
    await check(context);
    const input=createUserInput.parse(raw);
    if(input.companyIds.some(id=>!context.companyIds.includes(id)))throw new AdministrationDenied();
    branchRules(input.profileKey,input.companyIds,input.consolidatedView);
    const passwordHash=await hashPassword(input.password);
    try{
      return await mongoose.connection.transaction(async session=>{
        await lockSeats(context.tenantId,session,true);
        const count=await Company.countDocuments({_id:{$in:input.companyIds},tenantId:context.tenantId,active:true}).session(session);
        if(count!==input.companyIds.length)throw new AdministrationInputError();
        if(await User.exists({email:input.email}).session(session))throw new AdministrationConflict();
        const profiles=await ensureProfiles(context.tenantId,session);
        await validateTeam(context,input.profileKey,input.supervisedUserIds,input.companyIds,session);
        const role=profiles.find(role=>role?.key===input.profileKey);
        if(!role)throw new AdministrationInputError();
        const [user]=await User.create([{name:input.name,email:input.email,passwordHash,mustChangePassword:true}],{session});
        const fields=await assignment(context,String(user._id),input.profileKey,input.companyIds,input.regionIds??[],input.supervisorId??null,input.supervisedUserIds,session);
        await Membership.create([{...fields,tenantId:context.tenantId,userId:user._id,companyIds:input.companyIds,roleIds:[role._id],supervisedUserIds:input.supervisedUserIds,consolidatedView:input.consolidatedView}],{session});
        await AdministrationAudit.create([{tenantId:context.tenantId,actorId:context.userId,targetId:user._id,action:'user.created',regionIds:fields.regionIds,supervisorId:fields.supervisorId,supervisedUserIds:input.supervisedUserIds,profileKey:input.profileKey,active:true}],{session});
        return {id:String(user._id),name:user.name,email:user.email};
      });
    }catch(error){if((error as {code?:number}).code===11000)throw new AdministrationConflict();throw error;}
  },
  async update(context:AccessContext,userId:string,raw:unknown){
    const tenant=await check(context),input=updateUserInput.parse(raw);
    if(userId===context.userId||userId===String(tenant.primaryAdminId))throw new AdministrationDenied();
    if(input.supervisedUserIds.includes(userId))throw new AdministrationInputError();
    return mongoose.connection.transaction(async session=>{
      const member=await Membership.findOne({tenantId:context.tenantId,userId}).session(session);
      if(!member)return null;
      const previousCompanies=member.companyIds.map(String);
      if(previousCompanies.some(id=>!context.companyIds.includes(id)))throw new AdministrationDenied();
      // Branch change: only branches the administrator manages, still active in this tenant.
      const companies=input.companyIds??previousCompanies;
      if(companies.some(id=>!context.companyIds.includes(id)))throw new AdministrationDenied();
      if(input.companyIds&&await Company.countDocuments({_id:{$in:companies},tenantId:context.tenantId,active:true}).session(session)!==companies.length)throw new AdministrationInputError();
      const consolidatedView=input.consolidatedView??Boolean(member.consolidatedView);
      branchRules(input.profileKey,companies,consolidatedView);
      if(input.version!==undefined&&input.version!==member.adminVersion)throw new AdministrationConflict();
      await lockSeats(context.tenantId,session,!member.active&&input.active);
      const profiles=await ensureProfiles(context.tenantId,session);
      await validateTeam(context,input.profileKey,input.supervisedUserIds,companies,session);
      const role=profiles.find(role=>role?.key===input.profileKey);
      if(!role)throw new AdministrationInputError();
      let legacySupervisor:string|null=null;if(input.supervisorId===undefined&&!member.supervisorId&&input.profileKey==='seller'){const parents=await Membership.find({tenantId:context.tenantId,active:true,supervisedUserIds:userId}).session(session).limit(2);if(parents.length>1)throw new AdministrationInputError();legacySupervisor=parents[0]?String(parents[0].userId):null;}
      const fields=await assignment(context,userId,input.profileKey,companies,input.regionIds??(['seller','supervisor','technician','technical_coordinator'].includes(input.profileKey)?member.regionIds.map(String):[]),input.supervisorId!==undefined?input.supervisorId:(['seller','technician'].includes(input.profileKey)?member.supervisorId?String(member.supervisorId):legacySupervisor:null),input.supervisedUserIds,session);
      await Membership.updateOne({_id:member._id,tenantId:context.tenantId},{$inc:{adminVersion:1},$set:{...fields,active:input.active,roleIds:[role._id],supervisedUserIds:input.supervisedUserIds,companyIds:companies,consolidatedView}},{session,runValidators:true});
      if(input.profileKey!=='seller'||!input.active) await Membership.updateMany({tenantId:context.tenantId,supervisedUserIds:userId},{$pull:{supervisedUserIds:userId}},{session});
      await Session.deleteMany({userId,tenantId:context.tenantId},{session});
      await AdministrationAudit.create([{tenantId:context.tenantId,actorId:context.userId,targetId:userId,action:'user.updated',previous:{roleIds:member.roleIds.map(String),active:member.active,regionIds:member.regionIds.map(String),supervisorId:member.supervisorId?String(member.supervisorId):null,supervisedUserIds:member.supervisedUserIds.map(String)},regionIds:fields.regionIds,supervisorId:fields.supervisorId,supervisedUserIds:input.supervisedUserIds,profileKey:input.profileKey,active:input.active}],{session});
      return {id:userId,active:input.active,profileKey:input.profileKey};
    });
  },
};
