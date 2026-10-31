import {Schema,model} from 'mongoose';
import {expenseCategories} from '../../../../../packages/contracts/src/branches.js';
const scope={tenantId:{type:Schema.Types.ObjectId,required:true,immutable:true},companyId:{type:Schema.Types.ObjectId,required:true,immutable:true}};
const options={timestamps:true,versionKey:false,strict:'throw'} as const;
// Monthly operating expenses of a branch, used to compute profit or loss in the consolidated view. Archived, never deleted.
const expenseSchema=new Schema({...scope,month:{type:String,required:true,match:/^\d{4}-(0[1-9]|1[0-2])$/},category:{type:String,enum:[...expenseCategories],required:true},description:{type:String,required:true,maxlength:200},
 amountCents:{type:Number,required:true,min:1,max:1e13},archived:{type:Boolean,default:false},createdBy:{type:Schema.Types.ObjectId,required:true,immutable:true},version:{type:Number,default:0}},options);
expenseSchema.index({tenantId:1,companyId:1,month:1,archived:1});
export const BranchExpense=model('CrmBranchExpense',expenseSchema);
const auditSchema=new Schema({tenantId:{type:Schema.Types.ObjectId,required:true,immutable:true},companyId:{type:Schema.Types.ObjectId,default:null,immutable:true},actorId:{type:Schema.Types.ObjectId,required:true,immutable:true},
 action:{type:String,required:true,immutable:true},entityId:{type:Schema.Types.ObjectId,required:true,immutable:true},note:{type:String,default:'',maxlength:500,immutable:true}},options);
auditSchema.index({tenantId:1,createdAt:-1});
export const BranchAudit=model('CrmBranchAudit',auditSchema);
export async function initializeBranchModels(){await Promise.all([BranchExpense.init(),BranchAudit.init()]);}
