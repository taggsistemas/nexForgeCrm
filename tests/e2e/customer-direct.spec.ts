import {test,expect,type Page} from '@playwright/test';
const company='a'.repeat(24);
const account=(permissions:string[])=>({user:{id:'b'.repeat(24),name:'Administrativo',email:'adm@example.invalid'},tenant:{id:'c'.repeat(24),name:'Só Leite'},companies:[{id:company,name:'Matriz'}],permissions,security:{mustChangePassword:false,privacyAcceptanceRequired:false}});
const base=['company:read','lead:read','lead:write','customer:read','customer:write','contact:read','qualification:read','qualification:edit','qualification:submit'];
async function customers(page:Page,permissions:string[],posts:Record<string,unknown>[]){
 await page.route('**/api/v1/auth/session',route=>route.fulfill({json:account(permissions)}));
 await page.route('**/viacep.com.br/**',route=>route.fulfill({json:{logradouro:'Rua das Flores',bairro:'Centro',localidade:'Castro',uf:'PR'}}));
 await page.route('**/api/v1/companies/*/territories/options**',route=>route.fulfill({json:{items:[{id:'e'.repeat(24),name:'Vanessa'}]}}));
 await page.route('**/api/v1/companies/*/crm/**',route=>{const request=route.request();if(request.method()==='POST'&&new URL(request.url()).pathname.endsWith('/crm/customers')){posts.push(request.postDataJSON());return route.fulfill({status:201,json:{record:{id:'d'.repeat(24)}}});}return route.fulfill({json:{items:[],total:0,page:1,pageSize:20}});});
 await page.goto('/');if(test.info().project.name==='mobile')await page.getByRole('button',{name:'Abrir ou fechar menu'}).click();
 await page.getByRole('navigation').getByRole('button',{name:'Leads, clientes e contatos',exact:true}).click();await page.getByRole('tab',{name:'Clientes',exact:true}).click();
}
test('sales administration registers an approved customer directly, without a lead',async({page})=>{
 const posts:Record<string,unknown>[]=[];await customers(page,[...base,'qualification:approve','customer:register'],posts);
 await page.getByRole('button',{name:'+ Novo cliente'}).click();const modal=page.getByRole('dialog',{name:'Novo cliente — cadastro direto'});
 await expect(modal.getByText(/nasce aprovado/)).toBeVisible();await expect(modal.getByRole('button',{name:'Enviar para análise'})).toHaveCount(0);
 await modal.getByLabel('Nome / nome fantasia').fill('Fazenda Direta');await modal.getByLabel('Razão social / nome completo').fill('Fazenda Direta Ltda');await modal.getByLabel('Nome do contato principal').fill('Ana');
 await modal.getByLabel('E-mail').fill('compras@example.invalid');await modal.getByLabel('Telefone com DDD').fill('42999999999');await modal.getByLabel('CNPJ',{exact:true}).fill('11222333000181');
 await modal.getByLabel('Situação da IE').selectOption('isento');await modal.getByLabel('CEP').fill('84165000');await modal.getByLabel('CEP').blur();await expect(modal.getByLabel('Cidade')).toHaveValue('Castro');
 await modal.getByLabel('Número').fill('100');await modal.getByLabel('Limite de crédito (R$)').fill('5.000,00');await modal.getByLabel(/Prazos em dias/).fill('30,60');await modal.getByRole('checkbox',{name:'PIX'}).check();
 await modal.getByRole('button',{name:'Cadastrar cliente aprovado'}).click();await expect(modal).not.toBeVisible();
 expect(posts).toHaveLength(1);expect(posts[0]).toMatchObject({name:'Fazenda Direta',legalName:'Fazenda Direta Ltda',registrationStatus:'isento',address:{city:'Castro',state:'PR',number:'100'},commercial:{creditLimitCents:500000,paymentMethods:['pix'],paymentTermDays:[30,60]}});
 for(const field of ['version','ownerId','qualificationState','kind'])expect(posts[0]).not.toHaveProperty(field);
});
test('sales administration chooses which seller will serve the new customer',async({page})=>{
 const posts:Record<string,unknown>[]=[];await customers(page,[...base,'qualification:approve','customer:register','portfolio:read'],posts);
 await page.getByRole('button',{name:'+ Novo cliente'}).click();const modal=page.getByRole('dialog',{name:'Novo cliente — cadastro direto'});
 await modal.getByLabel('Vendedor responsável').selectOption({label:'Vanessa'});
 await modal.getByLabel('Nome / nome fantasia').fill('Fazenda da Vanessa');await modal.getByLabel('Razão social / nome completo').fill('Fazenda da Vanessa Ltda');await modal.getByLabel('Nome do contato principal').fill('Ana');
 await modal.getByLabel('E-mail').fill('compras@example.invalid');await modal.getByLabel('Telefone com DDD').fill('42999999999');await modal.getByLabel('CNPJ',{exact:true}).fill('11222333000181');
 await modal.getByLabel('Situação da IE').selectOption('isento');await modal.getByLabel('CEP').fill('84165000');await modal.getByLabel('CEP').blur();await expect(modal.getByLabel('Cidade')).toHaveValue('Castro');
 await modal.getByLabel('Número').fill('100');await modal.getByLabel('Limite de crédito (R$)').fill('5000');await modal.getByLabel('Limite de crédito (R$)').blur();await expect(modal.getByLabel('Limite de crédito (R$)')).toHaveValue('5.000,00');
 await modal.getByLabel(/Prazos em dias/).fill('30');await modal.getByRole('checkbox',{name:'PIX'}).check();
 await modal.getByRole('button',{name:'Cadastrar cliente aprovado'}).click();await expect(modal).not.toBeVisible();
 expect(posts[0]).toMatchObject({name:'Fazenda da Vanessa',ownerId:'e'.repeat(24),commercial:{creditLimitCents:500000}});
});
test('sellers keep the lead flow and do not see direct registration',async({page})=>{
 await customers(page,[...base],[]);await expect(page.getByRole('heading',{name:'Clientes cadastrados'})).toBeVisible();await expect(page.getByRole('button',{name:'+ Novo cliente'})).toHaveCount(0);
});
