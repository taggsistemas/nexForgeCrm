import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import mongoose from 'mongoose';
import {randomUUID} from 'node:crypto';
import request from 'supertest';
import {createApp} from '../../apps/api/src/app.js';
import {initializeClientModels,platformClients} from '../../apps/api/src/modules/platform/clients.js';
import {PlatformAdmin} from '../../apps/api/src/modules/platform/models.js';
import {AdministrationAudit} from '../../apps/api/src/modules/administration/models.js';
import {administrationService} from '../../apps/api/src/modules/administration/service.js';
import {identityService} from '../../apps/api/src/modules/identity/service.js';
import {hashPassword} from '../../apps/api/src/modules/identity/security.js';
import {QualificationAudit,QualificationSubmission,RelationshipAudit,initializeRelationshipModels} from '../../apps/api/src/modules/relationships/models.js';
import {initializeCatalogModels} from '../../apps/api/src/modules/catalog/models.js';
import {catalogService} from '../../apps/api/src/modules/catalog/service.js';
import {initializeOrderModels} from '../../apps/api/src/modules/orders/models.js';
import {orderService} from '../../apps/api/src/modules/orders/service.js';
import {initializeSupplyModels} from '../../apps/api/src/modules/supply/models.js';
import {initializeAccountSecurityModels} from '../../apps/api/src/modules/account-security/models.js';
import {addCalendarDays,dateParts} from '../../packages/contracts/src/agenda.js';
import {customerRegistrationFixture} from '../fixtures/customer.js';
import {prepareAccount} from '../fixtures/ready-account.js';
type Login=NonNullable<Awaited<ReturnType<typeof identityService.login>>>;
const uri=process.env.MONGODB_TEST_URI,database='nexforge_crm_test_'+randomUUID().replaceAll('-',''),origin='http://localhost:5173',password='direct-customer-password';
const app=createApp({origin,databaseReady:()=>true,identity:identityService}),headers=(login:Login)=>({Origin:origin,Cookie:'nf_session='+login.token});
const customer=(taxId:string,extra:Record<string,unknown>={})=>({name:'Fazenda Direta',contactName:'Ana Compras',legalName:'Fazenda Direta Ltda',taxId,registrationStatus:'isento',email:'compras@example.invalid',phone:'42999999999',customerType:'atacado',
 address:{postalCode:'84165000',street:'Rua Teste',number:'100',neighborhood:'Centro',city:'Castro',state:'PR',country:'Brasil'},commercial:{creditLimitCents:500000,paymentMethods:['pix','boleto'],paymentTermDays:[30,60]},...extra});
let admin:Login,salesAdmin:Login,seller:Login,manager:Login,company:string;
const path=()=>'/api/v1/companies/'+company+'/crm/customers';
describe.skipIf(!uri)('direct customer registration by sales administration',()=>{
 beforeAll(async()=>{
  await mongoose.connect(uri!,{dbName:database,serverSelectionTimeoutMS:10000});await Promise.all([initializeClientModels(),initializeRelationshipModels(),initializeCatalogModels(),initializeOrderModels(),initializeSupplyModels(),initializeAccountSecurityModels(),AdministrationAudit.init(),PlatformAdmin.init()]);
  const master=await PlatformAdmin.create({name:'Master',email:'direct-master@example.invalid',passwordHash:await hashPassword(password)});
  const created=await platformClients.create({...customerRegistrationFixture,name:'direct-tenant',slug:'direct-tenant',companyName:'direct-tenant',adminName:'direct-admin',adminEmail:'direct-admin@example.invalid',adminPassword:password},String(master._id));await prepareAccount(created.admin!.email);
  admin=(await identityService.login(created.admin!.email,password))!;company=admin.context.companyIds[0]!;
  const user=async(name:string,profileKey:string)=>{const row=await administrationService.create(admin.context,{name,email:name+'@example.invalid',password,profileKey,companyIds:[company]});await prepareAccount(row.email);return (await identityService.login(row.email,password))!;};
  salesAdmin=await user('dc-sales-admin','sales_admin');seller=await user('dc-seller','seller');manager=await user('dc-manager','manager');
 },120000);
 afterAll(async()=>{try{if(mongoose.connection.name===database)await mongoose.connection.dropDatabase();}finally{await mongoose.disconnect();}});
 it('creates an approved customer in the sales administrator portfolio, audited and ready for orders',async()=>{
  const response=await request(app).post(path()).set(headers(salesAdmin)).send(customer('11.222.333/0001-81'));expect(response.status).toBe(201);
  const record=response.body.record;expect(record).toMatchObject({kind:'customer',stage:'qualificado',ownerId:salesAdmin.context.userId,stateRegistration:'ISENTO',qualification:{state:'approved',revision:1}});
  expect(await QualificationAudit.countDocuments({partyId:record.id,action:'registered_direct',actorId:salesAdmin.context.userId})).toBe(1);
  expect(await QualificationSubmission.countDocuments({partyId:record.id,revision:1})).toBe(1);expect(await RelationshipAudit.countDocuments({entityId:record.id,action:'customer.created'})).toBe(1);
  const product=(await catalogService.saveProduct(admin.context,company,null,{description:'Teteira',kind:'product',unit:'pc',quantityDecimals:0,packaging:'unit',components:[],variableWeight:false,estimatedWeightGrams:null,ncm:'',cest:'',deliveryDays:1})).record.id;
  const order=await orderService.createDirect(salesAdmin.context,company,{partyId:record.id,items:[{productId:product,quantity:'1',unitPriceCents:1000}],expectedDeliveryDate:addCalendarDays(dateParts(new Date(),'America/Sao_Paulo').date,5),paymentMethod:'pix',paymentTermDays:[0]});
  expect(order.number).toMatch(/^PV-/);
  const owner=await request(app).post(path()).set(headers(admin)).send(customer('11.444.777/0001-61',{name:'Cliente do administrador'}));expect(owner.status).toBe(201);
  // The registrant may hand the customer to an active seller of the company; the seller then sees it in their own carteira.
  const handed=await request(app).post(path()).set(headers(salesAdmin)).send(customer('34.028.316/0001-03',{name:'Cliente da vendedora',ownerId:seller.context.userId}));
  expect(handed.status).toBe(201);expect(handed.body.record.ownerId).toBe(seller.context.userId);
  const seen=await request(app).get(path()).query({search:'Cliente da vendedora'}).set(headers(seller));expect(seen.status).toBe(200);expect(seen.body.items.map((row:{id:string})=>row.id)).toContain(handed.body.record.id);
  expect(await QualificationAudit.countDocuments({partyId:handed.body.record.id,action:'registered_direct',actorId:salesAdmin.context.userId})).toBe(1);
 },60000);
 it('keeps the lead flow for every other profile and refuses incomplete, duplicated or forged registrations',async()=>{
  for(const login of [seller,manager]){const refused=await request(app).post(path()).set(headers(login)).send(customer('45.723.174/0001-10'));expect(refused.status).toBe(400);expect(refused.body.code).toBe('QUALIFICATION_WORKFLOW_REQUIRED');}
  expect((await request(app).post(path()).set(headers(salesAdmin)).send(customer('11.222.333/0001-81',{name:'Duplicado'}))).status).toBe(409);
  for(const change of [{commercial:undefined},{taxId:''},{address:{country:'Brasil'}},{phone:'',email:''},{registrationStatus:'contribuinte',stateRegistration:''},{commercial:{creditLimitCents:0,paymentMethods:[],paymentTermDays:[30]}}])
   expect((await request(app).post(path()).set(headers(salesAdmin)).send({...customer('45.723.174/0001-10'),...change})).status).toBeGreaterThanOrEqual(400);
  for(const forged of [{qualificationState:'approved'},{ownerId:manager.context.userId},{ownerId:'f'.repeat(24)},{ownerId:'not-an-id'},{approvedBy:admin.context.userId},{kind:'lead'},{stage:'novo'}])
   expect((await request(app).post(path()).set(headers(salesAdmin)).send({...customer('45.723.174/0001-10'),...forged})).status).toBe(400);
  expect(await QualificationAudit.countDocuments({action:'registered_direct'})).toBe(3);
 },60000);
});
