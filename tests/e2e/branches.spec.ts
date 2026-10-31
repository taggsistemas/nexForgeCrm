import {test,expect,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
const matriz='a'.repeat(24),filial='b'.repeat(24);
const account=(permissions:string[],companies=[{id:matriz,name:'Matriz Castro'},{id:filial,name:'Filial Ponta Grossa'}])=>({user:{id:'c'.repeat(24),name:'Gestora',email:'gestora@example.invalid'},tenant:{id:'d'.repeat(24),name:'Só Leite'},companies,permissions,security:{mustChangePassword:false,privacyAcceptanceRequired:false}});
async function menu(page:Page,name:string){if(test.info().project.name==='mobile')await page.getByRole('button',{name:'Abrir ou fechar menu'}).click();await page.getByRole('navigation').getByRole('button',{name,exact:true}).click();}
const months=(branch:string,name:string,revenue:number,cogs:number,expenses:number)=>({companyId:branch,name,revenueCents:revenue,cogsCents:cogs,grossMarginCents:revenue-cogs,marginPercent:Math.round((revenue-cogs)*1000/revenue)/10,expensesCents:expenses,resultCents:revenue-cogs-expenses,costIncompleteCents:0,confirmedCents:revenue,confirmedCount:2,backlogCents:1000,purchasesCents:5000,stockValueCents:9000,months:[{month:'2030-10',revenueCents:revenue,cogsCents:cogs,expensesCents:expenses,resultCents:revenue-cogs-expenses}]});
test('a multi-branch manager switches the active branch and every module follows it; the consolidated view compares profit and loss',async({page})=>{
 const orderCompanies:string[]=[];
 await page.route('**/api/v1/auth/session',route=>route.fulfill({json:account(['company:read','customer:read','order:read','order:sales','order:service','branch:consolidated','expense:read','expense:write','cost:read'])}));
 await page.route('**/api/v1/companies/*/orders?**',route=>{orderCompanies.push(new URL(route.request().url()).pathname.split('/')[4]!);return route.fulfill({json:{items:[],total:0,page:1,pageSize:20}});});
 await page.route('**/api/v1/companies/*/dashboard**',route=>route.fulfill({json:{}}));
 await page.route('**/api/v1/branches/consolidated?**',route=>route.fulfill({json:{from:'2030-10',to:'2030-10',months:['2030-10'],costs:true,generatedAt:'2030-10-30T12:00:00.000Z',branches:[months(matriz,'Matriz Castro',200000,120000,50000),months(filial,'Filial Ponta Grossa',50000,30000,200000)],
  totals:{revenueCents:250000,cogsCents:150000,grossMarginCents:100000,marginPercent:40,expensesCents:250000,resultCents:-150000,costIncompleteCents:0,confirmedCents:250000,confirmedCount:4,backlogCents:2000,purchasesCents:10000,stockValueCents:18000}}}));
 let expense:Record<string,unknown>|null=null;
 await page.route('**/api/v1/companies/*/expenses**',route=>{if(route.request().method()==='POST'){expense={company:new URL(route.request().url()).pathname.split('/')[4],...route.request().postDataJSON()};return route.fulfill({status:201,json:{id:'e'.repeat(24)}});}return route.fulfill({json:{items:[],totalCents:0}});});
 await page.goto('/');
 const selector=page.getByRole('combobox',{name:'Filial'});await expect(selector).toHaveValue(matriz);
 await menu(page,'Pedidos de venda e serviço');await expect.poll(()=>orderCompanies.at(-1)).toBe(matriz);await expect(page.getByRole('combobox',{name:'Empresa'})).toHaveCount(0);
 await selector.selectOption(filial);await expect.poll(()=>orderCompanies.at(-1)).toBe(filial);await expect(page.locator('.nf-page-heading p')).toContainText('Filial Ponta Grossa');
 await page.reload();await expect(page.getByRole('combobox',{name:'Filial'})).toHaveValue(filial);
 await menu(page,'Resultado das filiais');
 const loss=page.getByRole('row',{name:/Filial Ponta Grossa/});await expect(loss).toContainText('Prejuízo');await expect(loss.locator('td.is-loss')).toContainText('-R$ 1.800,00');
 await expect(page.getByRole('row',{name:/Matriz Castro/})).toContainText('Lucro');await expect(page.getByRole('row',{name:/Total/})).toContainText('-R$ 1.500,00');
 await expect(page.getByRole('heading',{name:'Participação no faturamento'})).toBeVisible();
 const download=page.waitForEvent('download');await page.getByRole('button',{name:'Baixar Excel'}).click();const file=await download;expect(file.suggestedFilename()).toBe('resultado-filiais-2030-10-a-2030-10.xlsx');expect((await readFile((await file.path())!)).subarray(0,2).toString()).toBe('PK');
 await page.getByRole('tab',{name:/Despesas de Filial Ponta Grossa/}).click();await page.getByRole('button',{name:'Nova despesa'}).click();
 const modal=page.getByRole('dialog',{name:/Nova despesa/});await modal.getByLabel('Categoria').selectOption('aluguel');await modal.getByLabel('Descrição').fill('Aluguel do galpão');await modal.getByLabel('Valor (R$)').fill('5.000,00');await modal.getByRole('button',{name:'Salvar despesa'}).click();
 await expect.poll(()=>expense).toMatchObject({company:filial,category:'aluguel',description:'Aluguel do galpão',amountCents:500000});
 await page.screenshot({path:'artifacts/branches-'+test.info().project.name+'.png',fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});
test('the administrator creates a branch and links operational profiles to a single branch',async({page})=>{
 const posts:{url:string;body:Record<string,unknown>}[]=[];
 await page.route('**/api/v1/auth/session',route=>route.fulfill({json:account(['company:read','company:manage','user:manage','region:read'])}));
 await page.route('**/api/v1/branches',route=>{if(route.request().method()==='POST'){posts.push({url:'branches',body:route.request().postDataJSON()});return route.fulfill({status:201,json:{id:'f'.repeat(24),name:'Filial Carambeí',copiedProducts:12}});}
  return route.fulfill({json:{items:[{id:matriz,name:'Matriz Castro',active:true,users:5,version:0,createdAt:null},{id:filial,name:'Filial Ponta Grossa',active:true,users:2,version:0,createdAt:null}]}});});
 await page.route('**/api/v1/admin/users',route=>{if(route.request().method()==='POST'){posts.push({url:'users',body:route.request().postDataJSON()});return route.fulfill({status:201,json:{user:{id:'1'.repeat(24)}}});}return route.fulfill({json:{items:[],regions:[],profiles:[{key:'seller',name:'Vendedor',description:'',permissions:[]},{key:'manager',name:'Gerencial',description:'',permissions:[]}]}});});
 await page.goto('/');await menu(page,'Filiais');
 await page.getByRole('button',{name:'Nova filial'}).click();const branch=page.getByRole('dialog',{name:'Nova filial'});await branch.getByLabel('Nome da filial').fill('Filial Carambeí');await branch.getByLabel(/Copiar catálogo/).selectOption(matriz);await branch.getByRole('button',{name:'Salvar'}).click();
 await expect(page.getByText(/12 itens de catálogo copiados/)).toBeVisible();expect(posts[0]!.body).toEqual({name:'Filial Carambeí',copyCatalogFrom:matriz});
 await menu(page,'Usuários e equipes');await page.getByRole('button',{name:/Novo usuário/}).click();const form=page.getByRole('dialog');
 await expect(form.getByRole('combobox',{name:'Filial'})).toBeVisible();await expect(form.getByText('Visão consolidada')).toHaveCount(0);
 await form.getByLabel('Perfil de acesso').selectOption('manager');await expect(form.getByRole('checkbox',{name:'Filial Ponta Grossa'})).toBeVisible();
 await form.getByRole('checkbox',{name:'Filial Ponta Grossa'}).check();await form.getByRole('checkbox',{name:/Visão consolidada/}).check();
 await form.getByLabel('Nome do usuário').fill('Gestora Regional');await form.getByLabel('E-mail').fill('gestora@example.invalid');await form.getByRole('textbox',{name:/^Senha temporária/}).fill('senha-temporaria-123');await form.getByRole('textbox',{name:/^Confirmar senha/}).fill('senha-temporaria-123');
 await form.getByRole('button',{name:/Cadastrar usuário/}).click();await expect.poll(()=>posts.length).toBe(2);
 expect(posts[1]!.body).toMatchObject({profileKey:'manager',companyIds:[matriz,filial],consolidatedView:true});
});
