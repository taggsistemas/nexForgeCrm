import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import mongoose from 'mongoose';
import {randomUUID} from 'node:crypto';
import request from 'supertest';
import {createApp} from '../../apps/api/src/app.js';
import {initializeClientModels,platformClients} from '../../apps/api/src/modules/platform/clients.js';
import {PlatformAdmin,PlatformSession} from '../../apps/api/src/modules/platform/models.js';
import {platformAuth} from '../../apps/api/src/modules/platform/auth.js';
import {AdministrationAudit} from '../../apps/api/src/modules/administration/models.js';
import {administrationService} from '../../apps/api/src/modules/administration/service.js';
import {identityService} from '../../apps/api/src/modules/identity/service.js';
import {hashPassword} from '../../apps/api/src/modules/identity/security.js';
import {initializeRelationshipModels} from '../../apps/api/src/modules/relationships/models.js';
import {initializeCatalogModels} from '../../apps/api/src/modules/catalog/models.js';
import {initializeSupplyModels} from '../../apps/api/src/modules/supply/models.js';
import {initializeAccountSecurityModels} from '../../apps/api/src/modules/account-security/models.js';
import {ActivityTrail,initializeTrailModels} from '../../apps/api/src/modules/trail/models.js';
import {customerRegistrationFixture} from '../fixtures/customer.js';
import {prepareAccount} from '../fixtures/ready-account.js';
type Login=NonNullable<Awaited<ReturnType<typeof identityService.login>>>;
const uri=process.env.MONGODB_TEST_URI,database='nexforge_crm_test_'+randomUUID().replaceAll('-',''),origin='http://localhost:5173',password='trail-test-password';
const app=createApp({origin,databaseReady:()=>true,identity:identityService,platform:{auth:platformAuth,clients:platformClients}});
const headers=(token:string,master=false)=>({Origin:origin,Cookie:(master?'nf_master_session=':'nf_session=')+token});
let admin:Login,seller:Login,company:string,masterToken:string,otherTenant:string;
/** The trail is written after the response; wait until the expected rows exist. */
async function settle(filter:Record<string,unknown>,count:number){for(let attempt=0;attempt<50;attempt++){if(await ActivityTrail.countDocuments(filter)>=count)return;await new Promise(resolve=>setTimeout(resolve,40));}throw Error('trail not written');}
describe.skipIf(!uri)('activity trail: every request recorded with actor, company and masked data, visible only to TAGG',()=>{
 beforeAll(async()=>{
  await mongoose.connect(uri!,{dbName:database,serverSelectionTimeoutMS:10000});await Promise.all([initializeClientModels(),initializeRelationshipModels(),initializeCatalogModels(),initializeSupplyModels(),initializeTrailModels(),initializeAccountSecurityModels(),AdministrationAudit.init(),PlatformAdmin.init(),PlatformSession.init()]);
  const master=await PlatformAdmin.create({name:'Suporte TAGG',email:'trail-master@example.invalid',passwordHash:await hashPassword(password)});masterToken=(await platformAuth.login(master.email,password))!.token;
  const created=await platformClients.create({...customerRegistrationFixture,name:'trail-tenant',slug:'trail-tenant',companyName:'trail-tenant',adminName:'trail-admin',adminEmail:'trail-admin@example.invalid',adminPassword:password},String(master._id));await prepareAccount(created.admin!.email);
  otherTenant=(await platformClients.create({...customerRegistrationFixture,name:'trail-other',slug:'trail-other',companyName:'trail-other',adminName:'other-admin',adminEmail:'trail-other@example.invalid',adminPassword:password},String(master._id))).id;
  admin=(await identityService.login(created.admin!.email,password))!;company=admin.context.companyIds[0]!;
  const row=await administrationService.create(admin.context,{name:'Vendedora Trilha',email:'trail-seller@example.invalid',password,profileKey:'seller',companyIds:[company]});await prepareAccount(row.email);seller=(await identityService.login(row.email,password))!;
 },120000);
 afterAll(async()=>{try{if(mongoose.connection.name===database)await mongoose.connection.dropDatabase();}finally{await mongoose.disconnect();}});
 it('records logins without the password and every read, change and refusal with who, where and the masked body',async()=>{
  expect((await request(app).post('/api/v1/auth/login').set('Origin',origin).send({email:'trail-seller@example.invalid',password:'wrong-password-123'})).status).toBe(401);
  await settle({route:'/api/v1/auth/login'},1);
  const failed=(await ActivityTrail.findOne({route:'/api/v1/auth/login'}))!;expect(failed).toMatchObject({kind:'acesso',actorType:'anonimo',identifier:'trail-seller@example.invalid',outcome:'negado',status:401});expect(JSON.stringify(failed.body)).not.toContain('wrong-password');expect(failed.body).toMatchObject({password:'[mascarado]'});
  expect((await request(app).get('/api/v1/companies/'+company+'/supply/suppliers?search=leite').set(headers(admin.token))).status).toBe(200);
  const created=await request(app).post('/api/v1/companies/'+company+'/supply/suppliers').set({...headers(admin.token),'User-Agent':'trail-test-agent'}).send({name:'Distribuidora Rastreada',taxId:'11.444.777/0001-61',notes:'x'.repeat(700)});expect(created.status).toBe(201);
  expect((await request(app).post('/api/v1/companies/'+company+'/supply/suppliers').set(headers(seller.token)).send({name:'Sem permissão'})).status).toBe(403);
  expect((await request(app).get('/api/v1/auth/session').set(headers(seller.token))).status).toBe(200);
  await settle({tenantId:new mongoose.Types.ObjectId(admin.context.tenantId)},4);
  const read=(await ActivityTrail.findOne({method:'GET',route:'/api/v1/companies/:id/supply/suppliers'}))!;expect(read).toMatchObject({kind:'consulta',actorType:'usuario',outcome:'ok',body:null,query:{search:'leite'}});expect(String(read.actorId)).toBe(admin.context.userId);expect(String(read.companyId)).toBe(company);
  const change=(await ActivityTrail.findOne({method:'POST',status:201}))!;expect(change).toMatchObject({kind:'alteracao',userAgent:'trail-test-agent',outcome:'ok'});expect((change.body as {name:string;notes:string}).name).toBe('Distribuidora Rastreada');expect((change.body as {notes:string}).notes).toContain('[+200 caracteres]');
  const denied=(await ActivityTrail.findOne({method:'POST',status:403}))!;expect(denied).toMatchObject({outcome:'negado',errorCode:'ACCESS_DENIED'});expect(String(denied.actorId)).toBe(seller.context.userId);
  const session=(await ActivityTrail.findOne({route:'/api/v1/auth/session'}))!;expect(session).toMatchObject({kind:'acesso',actorType:'usuario'});expect(String(session.actorId)).toBe(seller.context.userId);
  expect(Math.round((change.expiresAt.valueOf()-change.at.valueOf())/86400000)).toBe(365);
  expect(await ActivityTrail.countDocuments({route:{$regex:'^/api/v1/health'}})).toBe(0);await request(app).get('/api/v1/health/live');expect(await ActivityTrail.countDocuments({route:{$regex:'health'}})).toBe(0);
 },60000);
 it('lets only the TAGG master session list, filter and open the trail',async()=>{
  expect((await request(app).get('/api/v1/taggmaster/trail').set(headers(admin.token))).status).toBe(401);
  const all=await request(app).get('/api/v1/taggmaster/trail').set(headers(masterToken,true));expect(all.status).toBe(200);expect(all.body.total).toBeGreaterThanOrEqual(5);
  const mine=await request(app).get('/api/v1/taggmaster/trail?'+new URLSearchParams({tenantId:admin.context.tenantId,user:'Vendedora',outcome:'negado'})).set(headers(masterToken,true));
  expect(mine.body.items.map((item:{action:string;actorName:string;tenantName:string;errorCode:string})=>[item.action,item.actorName,item.tenantName,item.errorCode])).toEqual([['Suprimentos · Fornecedores','Vendedora Trilha','trail-tenant','ACCESS_DENIED']]);
  const byLogin=await request(app).get('/api/v1/taggmaster/trail?user=trail-seller@example').set(headers(masterToken,true));expect(byLogin.body.items.some((item:{route:string;identifier:string})=>item.route==='/api/v1/auth/login'&&item.identifier==='trail-seller@example.invalid')).toBe(true);
  expect((await request(app).get('/api/v1/taggmaster/trail?tenantId='+otherTenant).set(headers(masterToken,true))).body.total).toBe(0);
  const changes=await request(app).get('/api/v1/taggmaster/trail?kind=alteracao&search=suppliers').set(headers(masterToken,true));expect(changes.body.items.every((item:{kind:string})=>item.kind==='alteracao')).toBe(true);
  const id=changes.body.items.find((item:{status:number})=>item.status===201).id,detail=await request(app).get('/api/v1/taggmaster/trail/'+id).set(headers(masterToken,true));
  expect(detail.body.record).toMatchObject({userAgent:'trail-test-agent',body:{name:'Distribuidora Rastreada'}});expect(detail.body.companyName).toBe('trail-tenant');
  expect((await request(app).get('/api/v1/taggmaster/trail?from=2026-13-01').set(headers(masterToken,true))).status).toBe(400);
  await settle({actorType:'master'},3);expect(await ActivityTrail.countDocuments({actorType:'master',identifier:'trail-master@example.invalid'})).toBeGreaterThanOrEqual(3);
 },60000);
});
