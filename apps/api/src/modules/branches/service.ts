import mongoose from 'mongoose';
import {z} from 'zod';
import type {AccessContext} from '../../../../../packages/contracts/src/index.js';
import {branchResult,expenseCategories,monthRange,type BranchResult,type BranchView,type ConsolidatedReport,type ExpenseView} from '../../../../../packages/contracts/src/branches.js';
import {companyScope,AccessDenied} from '../../infrastructure/access.js';
import {auditActorNames} from '../../infrastructure/audit-actors.js';
import {Company,Membership,Role,Tenant} from '../identity/models.js';
import {RecordConflict,RecordNotFound} from '../relationships/service.js';
import {CatalogAudit,CatalogProduct,CatalogSequence,PriceTable} from '../catalog/models.js';
import {SalesOrder} from '../orders/models.js';
import {StockBalance,StockMovement} from '../supply/models.js';
import {BranchAudit,BranchExpense} from './models.js';
const objectId=z.string().regex(/^[a-f0-9]{24}$/i);
const month=z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const branchCreateInput=z.object({name:z.string().trim().min(2).max(160),copyCatalogFrom:objectId.nullable().default(null)}).strict();
export const branchUpdateInput=z.object({version:z.number().int().min(0),name:z.string().trim().min(2).max(160).optional(),active:z.boolean().optional()}).strict();
export const expenseInput=z.object({month,category:z.enum(expenseCategories),description:z.string().trim().min(2).max(200),amountCents:z.number().int().min(1).max(1e13)}).strict();
export const expenseUpdateInput=expenseInput.partial().extend({version:z.number().int().min(0)}).strict();
export const expenseListInput=z.object({month:month.optional()}).strict();
export const consolidatedInput=z.object({from:month,to:month}).strict().refine(value=>value.from<=value.to&&monthRange(value.from,value.to).length<=24,{message:'Período de até 24 meses.'});
export class BranchRuleRejected extends Error {constructor(readonly code:string){super(code);}}
const oid=(id:string)=>new mongoose.Types.ObjectId(id);
async function transact<T>(fn:(session:mongoose.ClientSession)=>Promise<T>){try{return await mongoose.connection.transaction(fn);}catch(error){if((error as {code?:number}).code===11000)throw new RecordConflict();throw error;}}
function manage(ctx:AccessContext){if(!ctx.permissions.includes('company:manage'))throw new AccessDenied();}
/** Copies active catalog products (same codes, kit components remapped), the code sequence and the general price tables to a new branch. */
async function copyCatalog(ctx:AccessContext,from:string,to:mongoose.Types.ObjectId,session:mongoose.ClientSession){
 const products=await CatalogProduct.find({tenantId:ctx.tenantId,companyId:from}).session(session).lean(),ids=new Map(products.map(row=>[String(row._id),new mongoose.Types.ObjectId()]));
 const mapComponents=(items:unknown)=>Array.isArray(items)?items.flatMap((item:{productId?:unknown})=>ids.has(String(item.productId))?[{...item,productId:ids.get(String(item.productId))}]:[]):items;
 if(products.length)await CatalogProduct.insertMany(products.map(row=>({...row,_id:ids.get(String(row._id)),companyId:to,components:mapComponents((row as {components?:unknown}).components),createdAt:undefined,updatedAt:undefined})),{session});
 const sequence=await CatalogSequence.findOne({tenantId:ctx.tenantId,companyId:from}).session(session);if(sequence)await CatalogSequence.create([{tenantId:ctx.tenantId,companyId:to,value:sequence.value}],{session});
 const tables=await PriceTable.find({tenantId:ctx.tenantId,companyId:from,scope:'global',active:true}).session(session).lean();
 if(tables.length)await PriceTable.insertMany(tables.map(row=>({...row,_id:new mongoose.Types.ObjectId(),companyId:to,version:0,entries:row.entries.flatMap(entry=>ids.has(String(entry.productId))?[{productId:ids.get(String(entry.productId)),priceCents:entry.priceCents}]:[]),createdAt:undefined,updatedAt:undefined})),{session});
 if(products.length)await CatalogAudit.create([{tenantId:ctx.tenantId,companyId:to,actorId:ctx.userId,entityId:to,action:'catalog.copied_from_branch',version:products.length}],{session});
 return products.length;
}
export const branchService={
 /** Branches the user can see (administrators see every branch of the tenant to manage them). */
 async list(ctx:AccessContext){
  const filter=ctx.permissions.includes('company:manage')?{tenantId:ctx.tenantId}:{tenantId:ctx.tenantId,_id:{$in:ctx.companyIds}};
  const rows=await Company.find(filter).sort({name:1}).limit(200).lean();
  const counts=await Membership.aggregate([{$match:{tenantId:oid(ctx.tenantId),active:true}},{$unwind:'$companyIds'},{$group:{_id:'$companyIds',users:{$sum:1}}}]),users=new Map(counts.map(row=>[String(row._id),row.users as number]));
  return {items:rows.map(row=>({id:String(row._id),name:row.name as string,active:row.active as boolean,users:users.get(String(row._id))??0,version:(row as {version?:number}).version??0,createdAt:(row as {createdAt?:Date}).createdAt?.toISOString()??null}) satisfies BranchView)};
 },
 /** New branch: visible to the owner and every administrator; catalog optionally copied from a branch the creator manages. */
 async create(ctx:AccessContext,raw:unknown){
  manage(ctx);const input=branchCreateInput.parse(raw);
  if(input.copyCatalogFrom&&!ctx.companyIds.includes(input.copyCatalogFrom))throw new AccessDenied();
  return transact(async session=>{
   const tenant=await Tenant.findOne({_id:ctx.tenantId,active:true}).session(session);if(!tenant)throw new AccessDenied();
   if(await Company.exists({tenantId:ctx.tenantId,name:{$regex:'^'+input.name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$',$options:'i'}}).session(session))throw new BranchRuleRejected('DUPLICATE_NAME');
   const [company]=await Company.create([{tenantId:ctx.tenantId,name:input.name}],{session});
   const adminRoles=await Role.find({tenantId:ctx.tenantId,key:'tenant_admin'}).select('_id').session(session);
   await Membership.updateMany({tenantId:ctx.tenantId,$or:[{userId:ctx.userId},{userId:tenant.primaryAdminId},{roleIds:{$in:adminRoles.map(role=>role._id)}}]},{$addToSet:{companyIds:company!._id},$inc:{adminVersion:1}},{session});
   const copied=input.copyCatalogFrom?await copyCatalog(ctx,input.copyCatalogFrom,company!._id,session):0;
   await BranchAudit.create([{tenantId:ctx.tenantId,companyId:company!._id,actorId:ctx.userId,action:'branch.created',entityId:company!._id,note:copied?'Catálogo copiado: '+copied+' itens':''}],{session});
   return {id:String(company!._id),name:company!.name,copiedProducts:copied};
  });
 },
 async update(ctx:AccessContext,id:string,raw:unknown){
  manage(ctx);objectId.parse(id);const input=branchUpdateInput.parse(raw);
  return transact(async session=>{
   const row=await Company.findOne({_id:id,tenantId:ctx.tenantId}).session(session);if(!row)throw new RecordNotFound();if(((row as {version?:number}).version??0)!==input.version)throw new RecordConflict();
   if(input.active===false&&row.active&&await Company.countDocuments({tenantId:ctx.tenantId,active:true}).session(session)<=1)throw new BranchRuleRejected('LAST_BRANCH');
   await Company.updateOne({_id:row._id},{$set:{...(input.name?{name:input.name}:{}),...(input.active!==undefined?{active:input.active}:{})},$inc:{version:1}},{session});
   await BranchAudit.create([{tenantId:ctx.tenantId,companyId:row._id,actorId:ctx.userId,action:input.active===false?'branch.deactivated':input.active?'branch.activated':'branch.renamed',entityId:row._id,note:input.name??''}],{session});
   return {id,version:input.version+1};
  });
 },
};
function expenseView(row:InstanceType<typeof BranchExpense>,names:Map<string,string>):ExpenseView{return {id:String(row._id),month:row.month,category:row.category as ExpenseView['category'],description:row.description,amountCents:row.amountCents,createdBy:names.get(String(row.createdBy))??'',version:row.version,updatedAt:row.updatedAt.toISOString()};}
export const expenseService={
 async list(ctx:AccessContext,companyId:string,raw:unknown){
  const input=expenseListInput.parse(raw),scope=companyScope(ctx,companyId,'expense:read');
  const rows=await BranchExpense.find({...scope,archived:false,...(input.month?{month:input.month}:{})}).sort({month:-1,createdAt:-1}).limit(500);
  const names=await auditActorNames(ctx.tenantId,rows.map(row=>String(row.createdBy)));
  return {items:rows.map(row=>expenseView(row,names)),totalCents:rows.reduce((sum,row)=>sum+row.amountCents,0)};
 },
 async create(ctx:AccessContext,companyId:string,raw:unknown){
  const input=expenseInput.parse(raw),scope=companyScope(ctx,companyId,'expense:write');
  return transact(async session=>{const [row]=await BranchExpense.create([{...scope,...input,createdBy:ctx.userId}],{session});await BranchAudit.create([{...scope,actorId:ctx.userId,action:'expense.created',entityId:row!._id,note:input.description}],{session});return {id:String(row!._id)};});
 },
 async update(ctx:AccessContext,companyId:string,id:string,raw:unknown,archive=false){
  objectId.parse(id);const input=archive?z.object({version:z.number().int().min(0)}).strict().parse(raw):expenseUpdateInput.parse(raw),scope=companyScope(ctx,companyId,'expense:write');const {version,...fields}=input as {version:number}&Record<string,unknown>;
  return transact(async session=>{
   const row=await BranchExpense.findOneAndUpdate({...scope,_id:id,version,archived:false},{$set:archive?{archived:true}:fields,$inc:{version:1}},{new:true,session,runValidators:true});
   if(!row){if(await BranchExpense.exists({...scope,_id:id}).session(session))throw new RecordConflict();throw new RecordNotFound();}
   await BranchAudit.create([{...scope,actorId:ctx.userId,action:archive?'expense.archived':'expense.updated',entityId:row._id,note:''}],{session});return {id,version:row.version};
  });
 },
};
/**
 * Consolidated result per branch the user may see (live membership, active branches only).
 * Revenue = invoices issued in the period; cost of goods sold = each invoice's share of the order's frozen cost; result = revenue − cost − expenses.
 * Orders without cost on every line do not get an invented cost: their invoiced amount is reported as "cost incomplete".
 */
export async function consolidatedReport(ctx:AccessContext,raw:unknown):Promise<ConsolidatedReport>{
 if(!ctx.permissions.includes('branch:consolidated'))throw new AccessDenied();
 const input=consolidatedInput.parse(raw),months=monthRange(input.from,input.to),costs=ctx.permissions.includes('cost:read');
 const companies=await Company.find({tenantId:ctx.tenantId,_id:{$in:ctx.companyIds},active:true}).sort({name:1}).lean(),companyIds=companies.map(row=>row._id);
 const start=new Date(input.from+'-01T00:00:00-03:00'),[endYear,endMonth]=input.to.split('-').map(Number) as [number,number],end=new Date(new Date(Date.UTC(endYear,endMonth,1,3)).toISOString()),lastDay=new Date(end.valueOf()-86400000-3*3600000).toISOString().slice(0,10);
 const tenant=oid(ctx.tenantId);
 const [invoices,confirmed,backlog,expenses,purchases,stock]=await Promise.all([
  SalesOrder.aggregate([{$match:{tenantId:tenant,companyId:{$in:companyIds},'invoices.issueDate':{$gte:input.from+'-01',$lte:lastDay}}},
   {$project:{companyId:1,totalCents:1,invoices:1,cost:{$sum:'$items.costCents'},complete:{$allElementsTrue:[{$map:{input:'$items',as:'item',in:{$ne:[{$ifNull:['$$item.costCents',null]},null]}}}]}}},{$unwind:'$invoices'},
   {$match:{'invoices.issueDate':{$gte:input.from+'-01',$lte:lastDay}}},{$group:{_id:{company:'$companyId',month:{$substrBytes:['$invoices.issueDate',0,7]}},revenue:{$sum:'$invoices.amountCents'},
    cogs:{$sum:{$cond:['$complete',{$cond:[{$gt:['$totalCents',0]},{$divide:[{$multiply:['$invoices.amountCents','$cost']},'$totalCents']},0]},0]}},incomplete:{$sum:{$cond:['$complete',0,'$invoices.amountCents']}}}}]),
  SalesOrder.aggregate([{$match:{tenantId:tenant,companyId:{$in:companyIds},confirmedAt:{$gte:start,$lt:end}}},{$group:{_id:'$companyId',total:{$sum:'$totalCents'},count:{$sum:1}}}]),
  SalesOrder.aggregate([{$match:{tenantId:tenant,companyId:{$in:companyIds},status:{$in:['confirmado','entregue']}}},{$group:{_id:'$companyId',total:{$sum:{$subtract:['$totalCents','$invoicedCents']}}}}]),
  BranchExpense.aggregate([{$match:{tenantId:tenant,companyId:{$in:companyIds},archived:false,month:{$gte:input.from,$lte:input.to}}},{$group:{_id:{company:'$companyId',month:'$month'},total:{$sum:'$amountCents'}}}]),
  StockMovement.aggregate([{$match:{tenantId:tenant,companyId:{$in:companyIds},source:'compra',createdAt:{$gte:start,$lt:end}}},{$group:{_id:'$companyId',total:{$sum:{$divide:[{$multiply:['$quantityMilli',{$ifNull:['$unitCostCents',0]}]},1000]}}}}]),
  costs?StockBalance.aggregate([{$match:{tenantId:tenant,companyId:{$in:companyIds}}},{$lookup:{from:CatalogProduct.collection.name,localField:'productId',foreignField:'_id',pipeline:[{$project:{costCents:1}}],as:'product'}},{$unwind:'$product'},{$group:{_id:'$companyId',total:{$sum:{$divide:[{$multiply:['$quantityMilli',{$ifNull:['$product.costCents',0]}]},1000]}}}}]):Promise.resolve([]),
 ]);
 const pick=<T extends {_id:unknown}>(rows:T[],id:unknown)=>rows.find(row=>String(row._id)===String(id));
 const branches:BranchResult[]=companies.map(company=>{
  const id=String(company._id),perMonth=months.map(item=>{const inv=invoices.filter(row=>String(row._id.company)===id&&row._id.month===item),exp=expenses.filter(row=>String(row._id.company)===id&&row._id.month===item);
   const revenue=inv.reduce((sum,row)=>sum+row.revenue,0),cogs=costs?Math.round(inv.reduce((sum,row)=>sum+row.cogs,0)):null,spent=exp.reduce((sum,row)=>sum+row.total,0);return {month:item,revenueCents:revenue,cogsCents:cogs,expensesCents:spent,resultCents:branchResult(revenue,cogs,spent)};});
  const revenue=perMonth.reduce((sum,row)=>sum+row.revenueCents,0),cogs=costs?perMonth.reduce((sum,row)=>sum+(row.cogsCents??0),0):null,spent=perMonth.reduce((sum,row)=>sum+row.expensesCents,0),gross=cogs===null?null:revenue-cogs;
  return {companyId:id,name:company.name as string,revenueCents:revenue,cogsCents:cogs,grossMarginCents:gross,marginPercent:gross===null||!revenue?null:Math.round(gross*1000/revenue)/10,expensesCents:spent,resultCents:branchResult(revenue,cogs,spent),
   costIncompleteCents:costs?invoices.filter(row=>String(row._id.company)===id).reduce((sum,row)=>sum+row.incomplete,0):0,confirmedCents:pick(confirmed,id)?.total??0,confirmedCount:pick(confirmed,id)?.count??0,backlogCents:pick(backlog,id)?.total??0,
   purchasesCents:Math.round(pick(purchases,id)?.total??0),stockValueCents:costs?Math.round(pick(stock,id)?.total??0):null,months:perMonth};
 });
 const sum=(key:keyof BranchResult)=>branches.reduce((total,row)=>total+(Number(row[key])||0),0);
 const revenue=sum('revenueCents'),cogs=costs?sum('cogsCents'):null,gross=cogs===null?null:revenue-cogs,spent=sum('expensesCents');
 return {from:input.from,to:input.to,months,costs,branches,generatedAt:new Date().toISOString(),totals:{revenueCents:revenue,cogsCents:cogs,grossMarginCents:gross,marginPercent:gross===null||!revenue?null:Math.round(gross*1000/revenue)/10,expensesCents:spent,resultCents:branchResult(revenue,cogs,spent),
  costIncompleteCents:sum('costIncompleteCents'),confirmedCents:sum('confirmedCents'),confirmedCount:sum('confirmedCount'),backlogCents:sum('backlogCents'),purchasesCents:sum('purchasesCents'),stockValueCents:costs?sum('stockValueCents'):null}};
}
