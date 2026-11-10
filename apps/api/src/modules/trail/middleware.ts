import mongoose from 'mongoose';
import type {RequestHandler} from 'express';
import {sanitizeForTrail,trailOutcome,trailRetentionDays,type TrailKind} from '../../../../../packages/contracts/src/trail.js';
import {readOpaqueCookie,readSessionCookie,tokenHash} from '../identity/security.js';
import {Session} from '../identity/models.js';
import type {AuthorizedCompany} from '../../infrastructure/authorization.js';
import {ActivityTrail} from './models.js';
const objectId=/^[a-f0-9]{24}$/i;
/** Records every API request after the response is sent: it never delays or changes the response, and a failed write is ignored. */
export function activityTrail():RequestHandler{
 return (req,res,next)=>{
  if(req.method==='OPTIONS'||(req.originalUrl||req.url).startsWith('/api/v1/health/')){next();return;}
  const started=Date.now(),json=res.json.bind(res);
  // Keep the error code of refused requests (e.g. ACCESS_DENIED, ORDER_RULE_REJECTED:STATUS).
  res.json=(payload:unknown)=>{const value=payload as {code?:unknown;reason?:unknown}|null;if(res.statusCode>=400&&value&&typeof value.code==='string')res.locals.trailCode=value.code+(typeof value.reason==='string'?':'+value.reason:'');return json(payload);};
  res.on('finish',()=>{void record(req,res,started).catch(()=>undefined);});
  next();
 };
}
async function record(req:Parameters<RequestHandler>[0],res:Parameters<RequestHandler>[1],started:number){
 if(mongoose.connection.readyState!==1)return;
 const path=(req.originalUrl||req.url).split('?')[0]!.slice(0,500),route=path.replace(/[a-f0-9]{24}/gi,':id'),ids=[...new Set(path.match(/[a-f0-9]{24}/gi)??[])].map(id=>id.toLowerCase());
 const authorized=res.locals.authorizedCompany as AuthorizedCompany|undefined,master=res.locals.platformAdmin as {id:string;email:string}|undefined;
 let actorType:'usuario'|'master'|'anonimo'='anonimo',actorId:string|null=null,tenantId:string|null=null,identifier='';
 if(authorized){actorType='usuario';actorId=authorized.context.userId;tenantId=authorized.context.tenantId;}
 else if(master||route.startsWith('/api/v1/taggmaster')){const token=readOpaqueCookie(req.headers.cookie,'nf_master_session');if(master){actorType='master';actorId=master.id;identifier=master.email;}else if(token)identifier='sessão master inválida';}
 else{const token=readSessionCookie(req.headers.cookie);if(token){const session=await Session.findOne({tokenHash:tokenHash(token)}).select('userId tenantId').lean();if(session){actorType='usuario';actorId=String(session.userId);tenantId=String(session.tenantId);}}}
 const body=req.body&&typeof req.body==='object'?req.body as Record<string,unknown>:null;
 if(!actorId&&body&&typeof body.email==='string')identifier=body.email.trim().toLowerCase().slice(0,160);
 const companyMatch=/^\/api\/v1\/companies\/([a-f0-9]{24})/i.exec(path),companyId=authorized?.scope.companyId??companyMatch?.[1]?.toLowerCase()??null;
 const kind:TrailKind=/\/auth\/(login|logout|session)|\/taggmaster\/(login|logout|session)/.test(route)?'acesso':req.method==='GET'||req.method==='HEAD'?'consulta':'alteracao';
 const at=new Date(started);
 await ActivityTrail.create({at,kind,actorType,actorId:actorId&&objectId.test(actorId)?actorId:null,identifier,tenantId:tenantId&&objectId.test(tenantId)?tenantId:null,companyId:companyId&&objectId.test(companyId)?companyId:null,
  method:req.method,route,path,entityIds:ids.filter(id=>id!==companyId),status:res.statusCode,outcome:trailOutcome(res.statusCode),errorCode:String(res.locals.trailCode??'').slice(0,120),
  ip:String(req.ip??req.socket.remoteAddress??'').slice(0,80),userAgent:String(req.get('user-agent')??'').slice(0,300),durationMs:Date.now()-started,
  query:Object.keys(req.query??{}).length?sanitizeForTrail(req.query):null,body:kind==='consulta'||!body||/^\/api\/v1\/taggmaster\/clients\/:id\/admin\/password\/?$/i.test(route)?null:sanitizeForTrail(body),expiresAt:new Date(at.valueOf()+trailRetentionDays*86400000)});
}
