import {relationshipDashboard} from './dashboard.js';
import {qualificationWorkflow} from './qualification-workflow.js';
import {QualificationWorkflowRequired,QualificationSelfApproval} from './qualification-input.js';
import {PortfolioTransferRequired} from '../territories/errors.js';
import {QualificationRequired} from './qualification.js';
import {Router} from 'express';
import {ZodError} from 'zod';
/** Top-level field names of a rejected input; a whole-object rule (telefone ou e-mail) is reported as 'contact'. Unknown keys are never echoed. */
export function invalidFields(error:ZodError){return [...new Set(error.issues.filter(issue=>issue.code!=='unrecognized_keys').map(issue=>issue.path.length?String(issue.path[0]):'contact'))].filter(field=>/^[A-Za-z]{1,40}$/.test(field)).slice(0,10);}
import type {IdentityService} from '../identity/service.js';
import {authorizeCompany,type AuthorizedCompany} from '../../infrastructure/authorization.js';
import {AccessDenied} from '../../infrastructure/access.js';
import {relationshipService,RecordNotFound,RecordConflict,InvalidReference,DocumentAlreadyRegistered} from './service.js';
import {propertyService,PropertyHasEquipment} from './properties.js';
import {equipmentService,SerialAlreadyRegistered} from './equipment.js';
import {partyLists,InvalidListOption,ListOptionNotFound,ListVersionConflict} from './lists.js';
import type {PartyKind} from '../../../../../packages/contracts/src/relationships.js';
import type {Permission} from '../../../../../packages/contracts/src/index.js';
export function createRelationshipRouter(identity:IdentityService,origin:string){
 const router=Router({mergeParams:true});
 router.use((req,res,next)=>{if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.get('origin')!==origin){res.status(403).json({code:'ORIGIN_REJECTED'});return;}next();});
 const scope=(res:import('express').Response)=>(res.locals.authorizedCompany as AuthorizedCompany).context;
 router.get('/dashboard',authorizeCompany(identity,'company:read'),async(req,res)=>res.json(await relationshipDashboard(scope(res),String(req.params.companyId),req.query)));
 for(const [path,kind,read,write] of [['leads','lead','lead:read','lead:write'],['customers','customer','customer:read','customer:write']] as const){
  router.get('/'+path,authorizeCompany(identity,read),async(req,res)=>res.json(await relationshipService.list(scope(res),String(req.params.companyId),kind,req.query)));
  router.post('/'+path,authorizeCompany(identity,write),async(req,res)=>res.status(201).json({record:await relationshipService.create(scope(res),String(req.params.companyId),kind,req.body)}));
  router.patch('/'+path+'/:id',authorizeCompany(identity,write),async(req,res)=>res.json({record:await relationshipService.update(scope(res),String(req.params.companyId),kind,String(req.params.id),req.body)}));
  router.post('/'+path+'/:id/archive',authorizeCompany(identity,write),async(req,res)=>res.json(await relationshipService.archive(scope(res),String(req.params.companyId),kind,String(req.params.id),req.body)));
 }
 router.post('/leads/:id/convert',authorizeCompany(identity,'lead:write'),async(req,res)=>res.json({record:await relationshipService.convert(scope(res),String(req.params.companyId),String(req.params.id),req.body)}));
 router.get('/parties/:id/qualification',authorizeCompany(identity,'qualification:read'),async(req,res)=>res.json(await qualificationWorkflow.detail(scope(res),String(req.params.companyId),String(req.params.id))));
 router.patch('/parties/:id/qualification',authorizeCompany(identity,'qualification:edit'),async(req,res)=>res.json(await qualificationWorkflow.save(scope(res),String(req.params.companyId),String(req.params.id),req.body)));
 router.post('/parties/:id/qualification/submit',authorizeCompany(identity,'qualification:submit'),async(req,res)=>res.json(await qualificationWorkflow.submit(scope(res),String(req.params.companyId),String(req.params.id),req.body)));
 router.post('/parties/:id/qualification/approve',authorizeCompany(identity,'qualification:approve'),async(req,res)=>res.json(await qualificationWorkflow.decide(scope(res),String(req.params.companyId),String(req.params.id),'approve',req.body)));
 router.post('/parties/:id/qualification/return',authorizeCompany(identity,'qualification:approve'),async(req,res)=>res.json(await qualificationWorkflow.decide(scope(res),String(req.params.companyId),String(req.params.id),'return',req.body)));
 router.get('/references',authorizeCompany(identity,'contact:read'),async(req,res)=>res.json(await relationshipService.references(scope(res),String(req.params.companyId),req.query)));
 router.get('/lists',authorizeCompany(identity,'company:read'),async(req,res)=>res.json(await partyLists.list(scope(res),String(req.params.companyId))));
 router.post('/lists',authorizeCompany(identity,'list:manage'),async(req,res)=>res.status(201).json({record:await partyLists.create(scope(res),String(req.params.companyId),req.body)}));
 router.patch('/lists/:id',authorizeCompany(identity,'list:manage'),async(req,res)=>res.json({record:await partyLists.update(scope(res),String(req.params.companyId),String(req.params.id),req.body)}));
 router.get('/parties/:id/history',authorizeCompany(identity,'company:read'),async(req,res)=>res.json(await relationshipService.history(scope(res),String(req.params.companyId),String(req.params.id))));
 router.get('/technical-owners',authorizeCompany(identity,'customer:write'),async(req,res)=>res.json(await relationshipService.technicalOwners(scope(res),String(req.params.companyId))));
 router.get('/parties/:partyId/properties',authorizeCompany(identity,'company:read'),async(req,res)=>res.json(await propertyService.list(scope(res),String(req.params.companyId),String(req.params.partyId),req.query)));
 router.post('/parties/:partyId/properties',authorizeCompany(identity,'company:read'),async(req,res)=>res.status(201).json({record:await propertyService.create(scope(res),String(req.params.companyId),String(req.params.partyId),req.body)}));
 router.patch('/parties/:partyId/properties/:id',authorizeCompany(identity,'company:read'),async(req,res)=>res.json({record:await propertyService.update(scope(res),String(req.params.companyId),String(req.params.partyId),String(req.params.id),req.body)}));
 router.post('/parties/:partyId/properties/:id/archive',authorizeCompany(identity,'company:read'),async(req,res)=>res.json(await propertyService.archive(scope(res),String(req.params.companyId),String(req.params.partyId),String(req.params.id),req.body)));
 router.get('/parties/:partyId/equipment',authorizeCompany(identity,'company:read'),async(req,res)=>res.json(await equipmentService.list(scope(res),String(req.params.companyId),String(req.params.partyId),req.query)));
 router.post('/parties/:partyId/equipment',authorizeCompany(identity,'company:read'),async(req,res)=>res.status(201).json({record:await equipmentService.create(scope(res),String(req.params.companyId),String(req.params.partyId),req.body)}));
 router.patch('/parties/:partyId/equipment/:id',authorizeCompany(identity,'company:read'),async(req,res)=>res.json({record:await equipmentService.update(scope(res),String(req.params.companyId),String(req.params.partyId),String(req.params.id),req.body)}));
 router.post('/parties/:partyId/equipment/:id/archive',authorizeCompany(identity,'company:read'),async(req,res)=>res.json(await equipmentService.archive(scope(res),String(req.params.companyId),String(req.params.partyId),String(req.params.id),req.body)));
 router.get('/parties/:partyId/equipment/:id/timeline',authorizeCompany(identity,'company:read'),async(req,res)=>res.json(await equipmentService.timeline(scope(res),String(req.params.companyId),String(req.params.partyId),String(req.params.id))));
 router.get('/owners',authorizeCompany(identity,'company:read'),async(req,res)=>res.json(await relationshipService.owners(scope(res),String(req.params.companyId))));
 router.get('/parties/:partyId/contacts',authorizeCompany(identity,'contact:read'),async(req,res)=>res.json(await relationshipService.contacts(scope(res),String(req.params.companyId),String(req.params.partyId),req.query)));
 router.post('/parties/:partyId/contacts',authorizeCompany(identity,'contact:write'),async(req,res)=>res.status(201).json({record:await relationshipService.createContact(scope(res),String(req.params.companyId),String(req.params.partyId),req.body)}));
 router.patch('/parties/:partyId/contacts/:id',authorizeCompany(identity,'contact:write'),async(req,res)=>res.json({record:await relationshipService.updateContact(scope(res),String(req.params.companyId),String(req.params.partyId),String(req.params.id),req.body)}));
 router.post('/parties/:partyId/contacts/:id/archive',authorizeCompany(identity,'contact:write'),async(req,res)=>res.json({record:await relationshipService.updateContact(scope(res),String(req.params.companyId),String(req.params.partyId),String(req.params.id),req.body,true)}));
 router.use((error:unknown,_req:unknown,res:import('express').Response,next:import('express').NextFunction)=>{
  if(error instanceof QualificationSelfApproval){res.status(403).json({code:'SELF_APPROVAL_REJECTED'});return;}
  if(error instanceof QualificationWorkflowRequired){res.status(400).json({code:'QUALIFICATION_WORKFLOW_REQUIRED'});return;}
  if(error instanceof PortfolioTransferRequired){res.status(400).json({code:'PORTFOLIO_TRANSFER_REQUIRED'});return;}
  if(error instanceof QualificationRequired){res.status(400).json({code:'LEAD_QUALIFICATION_REQUIRED'});return;}
  if(error instanceof DocumentAlreadyRegistered){res.status(409).json({code:'DOCUMENT_ALREADY_REGISTERED'});return;}
  if(error instanceof SerialAlreadyRegistered){res.status(409).json({code:'SERIAL_ALREADY_REGISTERED'});return;}
  if(error instanceof PropertyHasEquipment){res.status(409).json({code:'PROPERTY_HAS_EQUIPMENT'});return;}
  if(error instanceof InvalidListOption){res.status(400).json({code:'INVALID_LIST_OPTION'});return;}
  if(error instanceof RecordNotFound||error instanceof ListOptionNotFound){res.status(404).json({code:'NOT_FOUND'});return;}
  if(error instanceof ListVersionConflict){res.status(409).json({code:'RECORD_CONFLICT'});return;}
  if(error instanceof RecordConflict){res.status(409).json({code:'RECORD_CONFLICT'});return;}
  if(error instanceof AccessDenied){res.status(403).json({code:'ACCESS_DENIED'});return;}
  // Only schema field names go back (never values), so the form can point at the field to fix.
  if(error instanceof ZodError){res.status(400).json({code:'INVALID_INPUT',fields:invalidFields(error)});return;}
  if(error instanceof InvalidReference){res.status(400).json({code:'INVALID_INPUT'});return;}
  next(error);
 });
 return router;
}
