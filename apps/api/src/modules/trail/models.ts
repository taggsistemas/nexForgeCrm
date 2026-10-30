import {Schema,model} from 'mongoose';
import {trailKinds,trailOutcomes} from '../../../../../packages/contracts/src/trail.js';
// Append-only trail of API requests. Removed automatically one year after the request (TTL on expiresAt).
const trailSchema=new Schema({at:{type:Date,required:true,immutable:true},kind:{type:String,enum:[...trailKinds],required:true,immutable:true},actorType:{type:String,enum:['usuario','master','anonimo'],required:true,immutable:true},
 actorId:{type:Schema.Types.ObjectId,default:null,immutable:true},identifier:{type:String,default:'',immutable:true},tenantId:{type:Schema.Types.ObjectId,default:null,immutable:true},companyId:{type:Schema.Types.ObjectId,default:null,immutable:true},
 method:{type:String,required:true,immutable:true},route:{type:String,required:true,immutable:true},path:{type:String,required:true,immutable:true},entityIds:{type:[String],default:[],immutable:true},
 status:{type:Number,required:true,immutable:true},outcome:{type:String,enum:[...trailOutcomes],required:true,immutable:true},errorCode:{type:String,default:'',immutable:true},
 ip:{type:String,default:'',immutable:true},userAgent:{type:String,default:'',immutable:true},durationMs:{type:Number,default:0,immutable:true},query:{type:Schema.Types.Mixed,default:null,immutable:true},body:{type:Schema.Types.Mixed,default:null,immutable:true},
 expiresAt:{type:Date,required:true,immutable:true}},{versionKey:false,strict:'throw',minimize:false});
trailSchema.index({expiresAt:1},{expireAfterSeconds:0});
trailSchema.index({at:-1});
trailSchema.index({tenantId:1,at:-1});
trailSchema.index({actorId:1,at:-1});
trailSchema.index({entityIds:1,at:-1});
export const ActivityTrail=model('CrmActivityTrail',trailSchema);
export async function initializeTrailModels(){await ActivityTrail.init();}
