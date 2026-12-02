import {describe,expect,it} from 'vitest';
import {referenceContact} from '../../packages/contracts/src/agenda';
describe('referenceContact',()=>{
 it('builds a one-line address and keeps contact channels',()=>{expect(referenceContact({contactName:'Ana',phone:'42996556658',email:'a@b.com.br',address:{street:'Rua São João',number:'92',complement:'Sala 2',neighborhood:'Chapada',city:'Ponta Grossa',state:'PR'}})).toEqual({contactName:'Ana',phone:'42996556658',email:'a@b.com.br',address:'Rua São João, 92 Sala 2 — Chapada — Ponta Grossa/PR'});});
 it('omits empty parts and tolerates missing data',()=>{expect(referenceContact({address:{city:'Guarapuava',state:'PR'}})).toEqual({contactName:'',phone:'',email:'',address:'Guarapuava/PR'});expect(referenceContact({}).address).toBe('');});
});
