import {Router,type Request,type Response,type NextFunction} from 'express';
import {ZodError} from 'zod';
import type {IdentityService} from '../identity/service.js';
import {readSessionCookie} from '../identity/security.js';
import {assertAccountReady} from '../../infrastructure/account-gate.js';
import {authorizeCompany,type AuthorizedCompany} from '../../infrastructure/authorization.js';
import {AccessDenied} from '../../infrastructure/access.js';
import {RecordConflict,RecordNotFound} from '../relationships/service.js';
import {BranchRuleRejected,branchService,consolidatedReport,expenseService} from './service.js';
function errors(error:unknown,_req:Request,res:Response,next:NextFunction){
 if(error instanceof AccessDenied){res.status(403).json({code:'ACCESS_DENIED'});return;}
 if(error instanceof RecordNotFound){res.status(404).json({code:'NOT_FOUND'});return;}
 if(error instanceof RecordConflict){res.status(409).json({code:'RECORD_CONFLICT'});return;}
 if(error instanceof BranchRuleRejected){res.status(400).json({code:'BRANCH_RULE_REJECTED',reason:error.code});return;}
 if(error instanceof ZodError){res.status(400).json({code:'INVALID_INPUT'});return;}next(error);
}
/** Tenant-level branch routes: list/manage branches and the consolidated report across the user's branches. */
export function createBranchRouter(identity:IdentityService,origin:string){
 const router=Router();
 router.use(async(req,res,next)=>{
  res.set('Cache-Control','no-store');
  if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.get('origin')!==origin){res.status(403).json({code:'ORIGIN_REJECTED'});return;}
  const token=readSessionCookie(req.headers.cookie),session=token?await identity.authenticate(token):null;
  if(!session){res.status(401).json({code:'AUTHENTICATION_REQUIRED'});return;}
  try{assertAccountReady(session.context);}catch(error){next(error);return;}
  res.locals.tenantContext=session.context;next();
 });
 router.get('/',async(_req,res)=>res.json(await branchService.list(res.locals.tenantContext)));
 router.post('/',async(req,res)=>res.status(201).json(await branchService.create(res.locals.tenantContext,req.body)));
 router.get('/consolidated',async(req,res)=>res.json(await consolidatedReport(res.locals.tenantContext,req.query)));
 router.patch('/:id',async(req,res)=>res.json(await branchService.update(res.locals.tenantContext,String(req.params.id),req.body)));
 router.use(errors);
 return router;
}
/** Expenses of one branch (company scope, live membership). */
export function createExpenseRouter(identity:IdentityService,origin:string){
 const router=Router({mergeParams:true});
 router.use((req,res,next)=>{if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.get('origin')!==origin){res.status(403).json({code:'ORIGIN_REJECTED'});return;}next();});
 const args=(req:Request,res:Response)=>[(res.locals.authorizedCompany as AuthorizedCompany).context,String(req.params.companyId)] as const;
 router.get('/',authorizeCompany(identity,'expense:read'),async(req,res)=>res.json(await expenseService.list(...args(req,res),req.query)));
 router.post('/',authorizeCompany(identity,'expense:write'),async(req,res)=>res.status(201).json(await expenseService.create(...args(req,res),req.body)));
 router.patch('/:id',authorizeCompany(identity,'expense:write'),async(req,res)=>res.json(await expenseService.update(...args(req,res),String(req.params.id),req.body)));
 router.post('/:id/archive',authorizeCompany(identity,'expense:write'),async(req,res)=>res.json(await expenseService.update(...args(req,res),String(req.params.id),req.body,true)));
 router.use(errors);
 return router;
}
