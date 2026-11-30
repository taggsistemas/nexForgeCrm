import {test,expect} from '@playwright/test';
for(const path of ['/','/taggmaster'])test('password visibility is explicit and preserves its value at '+path,async({page})=>{
 await page.route('**/api/v1/auth/session',route=>route.fulfill({status:401,json:{code:'AUTHENTICATION_REQUIRED'}}));await page.route('**/api/v1/taggmaster/session',route=>route.fulfill({status:401,json:{code:'MASTER_AUTHENTICATION_REQUIRED'}}));
 await page.goto(path);const input=page.getByLabel(path==='/'?'Senha':'Senha master',{exact:true});await input.fill('only-synthetic-password');await expect(input).toHaveAttribute('type','password');await page.getByRole('button',{name:'Mostrar senha',exact:true}).click();await expect(input).toHaveAttribute('type','text');await expect(input).toHaveValue('only-synthetic-password');await page.getByRole('button',{name:'Ocultar senha',exact:true}).click();await expect(input).toHaveAttribute('type','password');
});
test('master manages contracted seats and trial conversion through a modal',async({page})=>{
 let subscription={mode:'trial',licenseLimit:25,activeUsers:24,includedLicenses:25,extraLicenses:0,baseMonthlyCents:null as number|null,extraSeatMonthlyCents:null as number|null,extraMonthlyCents:0,estimatedMonthlyCents:null as number|null,trialStartedAt:new Date().toISOString(),trialEndsAt:new Date(Date.now()+30*86400000).toISOString(),expired:false,version:0};let payload:any;
 await page.route('**/api/v1/taggmaster/session',route=>route.fulfill({json:{admin:{id:'master',name:'Master',email:'master@example.invalid'}}}));await page.route('**/api/v1/taggmaster/clients?*',route=>route.fulfill({json:{items:[{id:'a'.repeat(24),name:'Cliente Licenças',slug:'cliente',companyName:'Empresa',active:true,admin:{name:'Admin',email:'admin@example.invalid'},createdAt:new Date().toISOString(),subscription}],total:1,page:1,pageSize:20}}));await page.route('**/api/v1/taggmaster/clients/*/subscription',async route=>{payload=route.request().postDataJSON();subscription={...subscription,...payload,extraLicenses:5,extraMonthlyCents:10000,estimatedMonthlyCents:20000,version:1};await route.fulfill({json:{client:{subscription}}});});
 await page.goto('/taggmaster');await expect(page.getByRole('table')).toContainText('24 / 25');await page.getByRole('button',{name:'Plano e licenças',exact:true}).click();const modal=page.getByRole('dialog',{name:'Plano e licenças do cliente',exact:true});await modal.getByRole('combobox',{name:'Modalidade',exact:true}).selectOption('paid');await modal.getByLabel('Licenças contratadas',{exact:true}).fill('30');await modal.getByLabel('Mensalidade base (R$)',{exact:true}).fill('100,00');await modal.getByLabel('Adicional por licença/mês (R$)',{exact:true}).fill('20,00');await expect(modal).toContainText('200,00');await page.screenshot({path:'artifacts/license-plan-'+test.info().project.name+'.png',fullPage:true});await modal.getByRole('button',{name:'Salvar plano',exact:true}).click();await expect(modal).not.toBeVisible();expect(payload).toEqual({mode:'paid',licenseLimit:30,baseMonthlyCents:10000,extraSeatMonthlyCents:2000,version:0});expect(payload).not.toHaveProperty('trialEndsAt');await expect(page.getByRole('table')).toContainText('24 / 30');
});
test('expired trial is explained after credential submission',async({page})=>{
 await page.route('**/api/v1/auth/session',route=>route.fulfill({status:401,json:{}}));await page.route('**/api/v1/auth/login',route=>route.fulfill({status:403,json:{code:'TRIAL_EXPIRED'}}));await page.goto('/');await page.getByLabel('E-mail',{exact:true}).fill('trial@example.invalid');await page.getByLabel('Senha',{exact:true}).fill('only-synthetic-password');await page.getByRole('button',{name:'Entrar no CRM',exact:true}).click();await expect(page.getByRole('alert')).toContainText('30 dias terminou');
});
test('master sets a temporary password for the selected client administrator', async ({ page }) => {
  const id = 'a'.repeat(24);
  const newPassword = 'synthetic-temporary-password';
  let payload: unknown;
  await page.route('**/api/v1/taggmaster/session', route => route.fulfill({
    json: { admin: { id: 'master', name: 'Master', email: 'master@example.invalid' } },
  }));
  await page.route('**/api/v1/taggmaster/clients?*', route => route.fulfill({
    json: {
      items: [{ id, name: 'Empresa Teste', slug: 'empresa-teste', companyName: 'Empresa Teste', active: true,
        canResetAdminPassword: true, admin: { name: 'Admin', email: 'admin@example.invalid' },
        createdAt: new Date().toISOString() }],
      total: 1, page: 1, pageSize: 20,
    },
  }));
  await page.route('**/api/v1/taggmaster/clients/' + id + '/admin/password', async route => {
    expect(route.request().method()).toBe('PATCH');
    payload = route.request().postDataJSON();
    await route.fulfill({ status: 204 });
  });

  await page.goto('/taggmaster');
  const row = page.getByRole('row').filter({ hasText: 'empresa-teste' });
  await expect(row.getByText('Ativa', { exact: true })).toHaveCSS('white-space', 'nowrap');
  const resetButton = row.getByRole('button', { name: 'Redefinir senha do administrador', exact: true });
  await expect(resetButton).toHaveText('Redefinir senha');
  const resetBounds = await resetButton.boundingBox();
  const planBounds = await row.getByRole('button', { name: 'Plano e licenças' }).boundingBox();
  expect(resetBounds).not.toBeNull();
  expect(planBounds).not.toBeNull();
  expect(planBounds!.y).toBeGreaterThan(resetBounds!.y + resetBounds!.height);
  await resetButton.click();
  const modal = page.getByRole('dialog', { name: 'Redefinir senha do administrador' });
  await expect(modal).toContainText('admin@example.invalid');
  await modal.locator('input[name="newPassword"]').fill(newPassword);
  const confirmation = modal.locator('input[name="confirmPassword"]');
  await confirmation.fill('different-test-password');
  const submit = modal.getByRole('button', { name: 'Redefinir senha', exact: true });
  await submit.click();
  await expect(modal.getByRole('alert')).toBeVisible();
  expect(payload).toBeUndefined();
  await confirmation.fill(newPassword);
  await submit.click();
  await expect(modal).not.toBeVisible();
  expect(payload).toEqual({ newPassword });
});
test('master searches a matrix and registers a branch under the selected client', async ({ page }) => {
  const matrixId = 'a'.repeat(24);
  let branchRequest: unknown;
  await page.route('**/api/v1/taggmaster/session', route => route.fulfill({
    json: { admin: { id: 'master', name: 'Master', email: 'master@example.invalid' } },
  }));
  await page.route('**/api/v1/taggmaster/clients?*', route => route.fulfill({
    json: { items: [], total: 0, page: 1, pageSize: 20 },
  }));
  await page.route('**/api/v1/taggmaster/clients/matrices?*', route => {
    const search = new URL(route.request().url()).searchParams.get('search');
    return route.fulfill({ json: {
      items: search === '11.222' ? [{ id: matrixId, name: 'Matriz Teste', taxId: '11222333000181' }] : [],
    } });
  });
  await page.route('**/api/v1/taggmaster/clients/' + matrixId + '/branches', async route => {
    expect(route.request().method()).toBe('POST');
    branchRequest = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { branch: { id: 'b'.repeat(24), name: 'Filial Norte' } } });
  });

  await page.goto('/taggmaster');
  await page.getByRole('button', { name: '+ Nova empresa', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'Nova empresa' });
  await modal.getByLabel('Tipo de empresa').selectOption('branch');
  const submit = modal.getByRole('button', { name: 'Cadastrar filial' });
  await expect(submit).toBeDisabled();
  await modal.getByLabel('Buscar matriz por CNPJ ou nome').fill('11.222');
  await modal.getByRole('button', { name: 'Matriz Teste · 11.222.333/0001-81' }).click();
  await modal.getByLabel('Nome fantasia', { exact: true }).fill('Filial Norte');
  await modal.getByLabel('Razão social', { exact: true }).fill('Empresa Teste Ltda');
  await modal.getByLabel('CNPJ da filial', { exact: true }).fill('11222333000262');
  await submit.click();
  await expect(modal).not.toBeVisible();
  expect(branchRequest).toEqual({ name: 'Filial Norte', companyName: 'Empresa Teste Ltda', taxId: '11.222.333/0002-62' });
});
