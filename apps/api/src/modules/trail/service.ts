import mongoose from 'mongoose';
import {z} from 'zod';
import {trailActionLabel,trailKinds,trailOutcomes,type TrailDetailView,type TrailItemView} from '../../../../../packages/contracts/src/trail.js';
import {Company,Tenant,User} from '../identity/models.js';
import {PlatformAdmin} from '../platform/models.js';
import {ActivityTrail} from './models.js';
const objectId=z.string().regex(/^[a-f0-9]{24}$/i);
const literal=(value:string)=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>{const date=new Date(value+'T00:00:00Z');return Number.isFinite(date.valueOf())&&date.toISOString().slice(0,10)===value;});
export const trailListInput=z.object({page:z.coerce.number().int().min(1).max(10000).default(1),tenantId:objectId.optional(),user:z.string().trim().max(120).default(''),kind:z.enum(trailKinds).optional(),outcome:z.enum(trailOutcomes).optional(),
 from:day.optional(),to:day.optional(),search:z.string().trim().max(120).default(''),entityId:objectId.optional()}).strict();
/** Calendar day boundaries in São Paulo (UTC−3, no daylight saving). */
const boundary=(value:string,end=false)=>new Date(Date.parse(value+'T00:00:00-03:00')+(end?86400000:0));
type Row=InstanceType<typeof ActivityTrail>;
async function names(rows:Row[]){
 const userIds=[...new Set(rows.filter(row=>row.actorType==='usuario'&&row.actorId).map(row=>String(row.actorId)))],masterIds=[...new Set(rows.filter(row=>row.actorType==='master'&&row.actorId).map(row=>String(row.actorId)))],tenantIds=[...new Set(rows.filter(row=>row.tenantId).map(row=>String(row.tenantId)))];
 const [users,masters,tenants]=await Promise.all([User.find({_id:{$in:userIds}}).select('name email').lean(),PlatformAdmin.find({_id:{$in:masterIds}}).select('name email').lean(),Tenant.find({_id:{$in:tenantIds}}).select('name').lean()]);
 return {people:new Map([...users,...masters].map(item=>[String(item._id),{name:item.name as string,email:item.email as string}])),tenants:new Map(tenants.map(item=>[String(item._id),item.name as string]))};
}
function view(row:Row,lookup:Awaited<ReturnType<typeof names>>):TrailItemView{
 const person=row.actorId?lookup.people.get(String(row.actorId)):undefined;
 return {id:String(row._id),at:row.at.toISOString(),kind:row.kind as TrailItemView['kind'],actorType:row.actorType as TrailItemView['actorType'],actorId:row.actorId?String(row.actorId):null,actorName:person?.name??(row.actorType==='master'?'TAGG Master':row.actorType==='anonimo'?'Não identificado':'Usuário removido'),actorEmail:person?.email??'',identifier:row.identifier,
  tenantId:row.tenantId?String(row.tenantId):null,tenantName:row.tenantId?lookup.tenants.get(String(row.tenantId))??'':'',companyId:row.companyId?String(row.companyId):null,method:row.method,route:row.route,action:trailActionLabel(row.method,row.route),entityIds:[...row.entityIds],status:row.status,outcome:row.outcome as TrailItemView['outcome'],errorCode:row.errorCode,ip:row.ip,durationMs:row.durationMs};
}
/** TAGG-only consultation of the activity trail. Callers must already hold a verified platform (master) session. */
export const trailService={
 async list(raw:unknown){
  const input=trailListInput.parse(raw),filter:Record<string,unknown>={};
  if(input.tenantId)filter.tenantId=new mongoose.Types.ObjectId(input.tenantId);
  if(input.kind)filter.kind=input.kind;if(input.outcome)filter.outcome=input.outcome;if(input.entityId)filter.entityIds=input.entityId.toLowerCase();
  if(input.from||input.to)filter.at={...(input.from?{$gte:boundary(input.from)}:{}),...(input.to?{$lt:boundary(input.to,true)}:{})};
  if(input.search)filter.route={$regex:literal(input.search.replace(/[a-f0-9]{24}/gi,':id')),$options:'i'};
  if(input.user){const text=literal(input.user),users=await User.find({$or:[{name:{$regex:text,$options:'i'}},{email:{$regex:text,$options:'i'}}]}).select('_id').limit(200).lean();
   filter.$or=[{actorId:{$in:users.map(user=>user._id)}},{identifier:{$regex:text,$options:'i'}}];}
  const [rows,total]=await Promise.all([ActivityTrail.find(filter).sort({at:-1,_id:-1}).skip((input.page-1)*50).limit(50),ActivityTrail.countDocuments(filter)]);
  const lookup=await names(rows);return {items:rows.map(row=>view(row,lookup)),total,page:input.page,pageSize:50};
 },
 async detail(id:string){
  if(!objectId.safeParse(id).success)return null;const row=await ActivityTrail.findById(id);if(!row)return null;
  const base=view(row,await names([row])),company=row.companyId?await Company.findById(row.companyId).select('name').lean():null;
  return {record:{...base,path:row.path,userAgent:row.userAgent,query:row.query,body:row.body} satisfies TrailDetailView,companyName:(company?.name as string|undefined)??''};
 },
 async tenants(){return {items:(await Tenant.find({}).select('name').sort({name:1}).limit(1000).lean()).map(row=>({id:String(row._id),name:row.name as string}))};},
};
