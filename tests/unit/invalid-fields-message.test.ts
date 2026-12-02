import {describe,expect,it} from 'vitest';
import {invalidFieldsMessage} from '../../apps/web/src/features/relationships/api';
describe('invalidFieldsMessage',()=>{
 it('names the rejected fields in Portuguese',()=>{expect(invalidFieldsMessage(['email'])).toBe('Confira: e-mail (use o formato nome@empresa.com.br).');expect(invalidFieldsMessage(['contact','ownerId'])).toBe('Confira: informe telefone ou e-mail; vendedor.');});
 it('falls back to the general message for unknown fields',()=>{expect(invalidFieldsMessage(['zzz'])).toBe('Confira os campos, o documento e o vendedor selecionado.');});
});
