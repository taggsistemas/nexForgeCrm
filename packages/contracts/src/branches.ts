import type {ProfileKey} from './profiles.js';
/** Branches (filiais) are the tenant's companies. Only these profiles may be linked to more than one branch. */
export const multiBranchProfiles:readonly ProfileKey[]=['tenant_admin','manager','supervisor','director'];
export const canHaveManyBranches=(profileKey:string|null|undefined)=>multiBranchProfiles.includes(profileKey as ProfileKey);
export interface BranchView {id:string;name:string;active:boolean;users:number;version:number;createdAt:string|null}
export const expenseCategories=['pessoal','aluguel','veiculos','impostos','marketing','servicos','utilidades','outros'] as const;
export type ExpenseCategory=typeof expenseCategories[number];
export const expenseCategoryNames:Readonly<Record<ExpenseCategory,string>>={pessoal:'Pessoal e encargos',aluguel:'Aluguel e condomínio',veiculos:'Veículos e combustível',impostos:'Impostos e taxas',marketing:'Marketing',servicos:'Serviços de terceiros',utilidades:'Energia, água e telefone',outros:'Outras despesas'};
export interface ExpenseView {id:string;month:string;category:ExpenseCategory;description:string;amountCents:number;createdBy:string;version:number;updatedAt:string}
export interface BranchMonth {month:string;revenueCents:number;cogsCents:number|null;expensesCents:number;resultCents:number|null}
export interface BranchResult {companyId:string;name:string;revenueCents:number;cogsCents:number|null;grossMarginCents:number|null;marginPercent:number|null;expensesCents:number;resultCents:number|null;
 costIncompleteCents:number;confirmedCents:number;confirmedCount:number;backlogCents:number;purchasesCents:number;stockValueCents:number|null;months:BranchMonth[]}
/** Consolidated view across the branches a user may see. Cost-derived values are null without cost:read. */
export interface ConsolidatedReport {from:string;to:string;months:string[];costs:boolean;branches:BranchResult[];totals:Omit<BranchResult,'companyId'|'name'|'months'>;generatedAt:string}
/** Months (YYYY-MM) from start to end inclusive. */
export function monthRange(from:string,to:string){const out:string[]=[];let [year,month]=from.split('-').map(Number) as [number,number];const [endYear,endMonth]=to.split('-').map(Number) as [number,number];
 while(year<endYear||year===endYear&&month<=endMonth){out.push(year+'-'+String(month).padStart(2,'0'));month++;if(month>12){month=1;year++;}if(out.length>36)break;}return out;}
/** Gross result of a branch: revenue − cost of goods sold − expenses; null when costs are not visible. */
export function branchResult(revenueCents:number,cogsCents:number|null,expensesCents:number){return cogsCents===null?null:revenueCents-cogsCents-expensesCents;}
