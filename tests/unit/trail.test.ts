import {describe,it,expect} from 'vitest';
import {sanitizeForTrail,trailActionLabel,trailOutcome} from '../../packages/contracts/src/trail.js';
import {trailListInput} from '../../apps/api/src/modules/trail/service.js';
describe('activity trail rules',()=>{
 it('never keeps secrets and bounds what is stored from a request',()=>{
  const value=sanitizeForTrail({email:'a@b.c',password:'segredo-1',newPassword:'x',currentPassword:'y',token:'t',nested:{apiKey:'k',Authorization:'Bearer z',items:Array.from({length:60},(_,index)=>index)},logo:'data:image/jpeg;base64,'+'A'.repeat(4096),notes:'n'.repeat(520)}) as Record<string,unknown>;
  expect(value).toMatchObject({email:'a@b.c',password:'[mascarado]',newPassword:'[mascarado]',currentPassword:'[mascarado]',token:'[mascarado]',nested:{apiKey:'[mascarado]',Authorization:'[mascarado]'},logo:'[arquivo 3 KB omitido]'});
  expect(JSON.stringify(value)).not.toMatch(/segredo-1|Bearer/);expect((value.nested as {items:unknown[]}).items).toHaveLength(51);expect(value.notes).toMatch(/\[\+20 caracteres\]$/);
  let deep:Record<string,unknown>={leaf:1};for(let index=0;index<10;index++)deep={child:deep};expect(JSON.stringify(sanitizeForTrail(deep))).toContain('conteúdo aninhado omitido');
 });
 it('labels actions and results in plain language',()=>{
  expect(trailActionLabel('POST','/api/v1/companies/:id/orders/:id/deliver')).toBe('Pedidos · Entrega');
  expect(trailActionLabel('GET','/api/v1/companies/:id/supply/purchases')).toBe('Suprimentos · Consulta de compras');
  expect(trailActionLabel('PATCH','/api/v1/companies/:id/crm/customers/:id')).toBe('Cadastros · Alteração');
  expect(trailActionLabel('POST','/api/v1/auth/login')).toBe('Acesso · Login');
  expect([200,201,401,403,404,409,400,422,500].map(trailOutcome)).toEqual(['ok','ok','negado','negado','nao_encontrado','conflito','invalido','invalido','erro']);
 });
 it('accepts only real calendar days and known filters',()=>{
  expect(trailListInput.safeParse({from:'2030-02-30'}).success).toBe(false);expect(trailListInput.safeParse({from:'2030-02-28',kind:'alteracao'}).success).toBe(true);expect(trailListInput.safeParse({tenantId:'x'}).success).toBe(false);expect(trailListInput.safeParse({$where:'1'}).success).toBe(false);
 });
});
