import {describe,expect,it} from 'vitest';
import {finishMoney,maskMoney} from '../../apps/web/src/components/money.js';
import {moneyToCents} from '../../packages/contracts/src/opportunities.js';
describe('money input mask',()=>{
 it('groups thousands while typing and keeps up to two decimals',()=>{
  expect(maskMoney('100000000')).toBe('100.000.000');expect(maskMoney('1000000,5')).toBe('1.000.000,5');expect(maskMoney('12,345')).toBe('12,34');
  expect(maskMoney('R$ 1.234,56')).toBe('1.234,56');expect(maskMoney(',5')).toBe('0,5');expect(maskMoney('007')).toBe('7');expect(maskMoney('')).toBe('');
 });
 it('completes the cents on blur and stays readable by moneyToCents',()=>{
  for(const [typed,shown,cents] of [['100000000','100.000.000,00',10000000000],['5000','5.000,00',500000],['0','0,00',0],['1234,5','1.234,50',123450]] as const){
   expect(finishMoney(typed)).toBe(shown);if(cents)expect(moneyToCents(shown)).toBe(cents);
  }
  expect(finishMoney('')).toBe('');
 });
});
