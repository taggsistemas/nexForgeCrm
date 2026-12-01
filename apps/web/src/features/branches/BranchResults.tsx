import {useEffect,useState,type FormEvent} from 'react';
import {Modal} from '../../components/Modal';
import {downloadXlsx} from '../../components/ReportTable';
import {IndicatorCharts} from '../indicators/IndicatorCharts';
import {expenseCategories,expenseCategoryNames,type BranchResult,type ConsolidatedReport,type ExpenseView} from '../../../../../packages/contracts/src/branches';
import type {IndicatorChart} from '../../../../../packages/contracts/src/indicators';
import {moneyToCents} from '../../../../../packages/contracts/src/opportunities';
import {branchCall} from './Branches';
import {maskMoney,finishMoney} from '../../components/money';
type Account={companies:{id:string;name:string}[];permissions?:string[]};
const money=(cents:number|null)=>cents===null?'—':new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
const thisMonth=()=>new Date(Date.now()-3*3600000).toISOString().slice(0,7);
const monthsBack=(count:number)=>{const date=new Date(Date.now()-3*3600000);date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()-count);return date.toISOString().slice(0,7);};
const monthLabel=(month:string)=>month.split('-').reverse().join('/');
/** Consolidated result of the branches the user may see (enabled by the administrator) and the expenses of the active branch. */
export function BranchResults({account,branch}:{account:Account;branch:{id:string;name:string}}){
 const permissions=account.permissions??[],canConsolidate=permissions.includes('branch:consolidated'),canExpenses=permissions.includes('expense:read'),canWrite=permissions.includes('expense:write');
 const [tab,setTab]=useState<'consolidated'|'expenses'>(canConsolidate?'consolidated':'expenses');
 return <section className="nf-crm nf-branch-results">
  {canConsolidate&&canExpenses&&<div role="tablist" aria-label="Resultado das filiais" className="nf-field-actions"><button role="tab" aria-selected={tab==='consolidated'} className={tab==='consolidated'?'nf-primary':'nf-secondary'} onClick={()=>setTab('consolidated')}>Consolidado das filiais</button><button role="tab" aria-selected={tab==='expenses'} className={tab==='expenses'?'nf-primary':'nf-secondary'} onClick={()=>setTab('expenses')}>Despesas de {branch.name}</button></div>}
  {tab==='consolidated'&&canConsolidate?<Consolidated/>:<Expenses company={branch.id} name={branch.name} canWrite={canWrite}/>}
 </section>;
}
function Consolidated(){
 const [from,setFrom]=useState(monthsBack(5)),[to,setTo]=useState(thisMonth()),[report,setReport]=useState<ConsolidatedReport|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState('');
 async function load(event?:FormEvent){event?.preventDefault();if(to<from){setError('O mês final deve ser igual ou posterior ao inicial.');return;}setLoading(true);setError('');
  try{setReport(await branchCall('/consolidated?'+new URLSearchParams({from,to})));}catch(cause){setError((cause as Error).message==='Confira os campos e tente novamente.'?'Período de até 24 meses.':(cause as Error).message);}finally{setLoading(false);}}
 useEffect(()=>{void load();},[]);
 const charts:IndicatorChart[]=report?[
  {key:'resultado',title:'Resultado por filial',subtitle:report.costs?'Faturado − custo − despesas no período':'Sem permissão de custo: mostrando faturamento',kind:'bars',unit:'cents',series:report.costs?['Faturado','Custo + despesas','Resultado']:['Faturado'],points:report.branches.map(row=>({label:row.name,values:report.costs?[row.revenueCents,(row.cogsCents??0)+row.expensesCents,Math.max(0,row.resultCents??0)]:[row.revenueCents]}))},
  {key:'mensal',title:'Faturamento mensal por filial',subtitle:monthLabel(report.from)+' a '+monthLabel(report.to),kind:'line',unit:'cents',series:report.branches.map(row=>row.name),points:report.months.map((month,index)=>({label:month,values:report.branches.map(row=>row.months[index]?.revenueCents??0)}))},
  {key:'participacao',title:'Participação no faturamento',subtitle:'Período selecionado',kind:'pie',unit:'cents',series:['Faturado'],points:report.branches.map(row=>({label:row.name,values:[row.revenueCents]}))},
 ]:[];
 function exportExcel(){if(!report)return;const columns=[{key:'b',label:'Filial',kind:'text' as const},{key:'r',label:'Faturado',kind:'cents' as const},{key:'c',label:'Custo dos produtos',kind:'cents' as const},{key:'g',label:'Margem bruta',kind:'cents' as const},{key:'p',label:'Margem %',kind:'percent' as const},{key:'e',label:'Despesas',kind:'cents' as const},{key:'s',label:'Resultado',kind:'cents' as const},{key:'o',label:'Pedidos confirmados',kind:'cents' as const},{key:'a',label:'A faturar',kind:'cents' as const},{key:'u',label:'Compras recebidas',kind:'cents' as const},{key:'t',label:'Estoque (custo)',kind:'cents' as const}];
  const line=(row:Omit<BranchResult,'companyId'|'name'|'months'>,name:string)=>[name,row.revenueCents,row.cogsCents,row.grossMarginCents,row.marginPercent,row.expensesCents,row.resultCents,row.confirmedCents,row.backlogCents,row.purchasesCents,row.stockValueCents];
  downloadXlsx('resultado-filiais-'+report.from+'-a-'+report.to+'.xlsx','Resultado das filiais',columns,[...report.branches.map(row=>line(row,row.name)),line(report.totals,'Total')]);}
 const outcome=(cents:number|null)=>cents===null?'':cents<0?'is-loss':'is-profit';
 return <>
  <section className="nf-panel"><form className="nf-filter-bar nf-branch-period" onSubmit={load}><label>De (mês)<input type="month" required value={from} onChange={event=>setFrom(event.target.value)}/></label><label>Até (mês)<input type="month" required value={to} onChange={event=>setTo(event.target.value)}/></label><button className="nf-primary" disabled={loading}>{loading?'Calculando…':'Atualizar'}</button></form>
   <p className="nf-muted">Faturado = notas lançadas no período. Custo = custo congelado nos pedidos, proporcional ao faturado. Resultado = faturado − custo − despesas lançadas da filial. Pedidos sem custo em todos os itens não recebem custo inventado e aparecem como "custo incompleto".</p></section>
  {error&&<p role="alert" className="nf-error">{error}</p>}
  {report&&<><IndicatorCharts charts={charts}/>
   <section className="nf-panel"><div className="nf-section-heading"><h2>Comparativo das filiais</h2><button type="button" className="nf-secondary" onClick={exportExcel}>Baixar Excel</button></div>
    <div className="nf-table-scroll"><table className="nf-admin-table nf-report-table nf-branch-table"><thead><tr><th>Filial</th><th>Faturado</th><th>Custo</th><th>Margem bruta</th><th>Despesas</th><th>Resultado</th><th>Pedidos confirmados</th><th>A faturar</th><th>Compras recebidas</th><th>Estoque</th></tr></thead>
     <tbody>{[...report.branches.map(row=>({...row,label:row.name})),{...report.totals,label:'Total',companyId:'total',name:'Total',months:[]}].map(row=><tr key={row.companyId} className={row.companyId==='total'?'is-total':''}>
      <td data-label="Filial"><strong>{row.label}</strong>{row.costIncompleteCents>0&&<small>Custo incompleto em {money(row.costIncompleteCents)}</small>}</td><td data-label="Faturado">{money(row.revenueCents)}</td><td data-label="Custo">{money(row.cogsCents)}</td>
      <td data-label="Margem bruta">{money(row.grossMarginCents)}{row.marginPercent!==null&&<small>{String(row.marginPercent).replace('.',',')}%</small>}</td><td data-label="Despesas">{money(row.expensesCents)}</td>
      <td data-label="Resultado" className={outcome(row.resultCents)}><strong>{money(row.resultCents)}</strong>{row.resultCents!==null&&<small>{row.resultCents<0?'Prejuízo':'Lucro'}</small>}</td>
      <td data-label="Pedidos confirmados">{money(row.confirmedCents)}<small>{row.confirmedCount} pedido(s)</small></td><td data-label="A faturar">{money(row.backlogCents)}</td><td data-label="Compras recebidas">{money(row.purchasesCents)}</td><td data-label="Estoque">{money(row.stockValueCents)}</td></tr>)}</tbody></table></div>
    {!report.costs&&<p className="nf-field-hint">Seu perfil não vê custos: custo, margem, resultado e estoque não são exibidos.</p>}</section></>}
 </>;
}
function Expenses({company,name,canWrite}:{company:string;name:string;canWrite:boolean}){
 const [month,setMonth]=useState(thisMonth()),[rows,setRows]=useState<ExpenseView[]>([]),[total,setTotal]=useState(0),[refresh,setRefresh]=useState(0),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [editor,setEditor]=useState<{row?:ExpenseView}|null>(null),[draft,setDraft]=useState({month:thisMonth(),category:'outros',description:'',amount:''}),[busy,setBusy]=useState(false),[formError,setFormError]=useState('');
 const call=async(path:string,options:RequestInit={})=>{const response=await fetch('/api/v1/companies/'+company+'/expenses'+path,{...options,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'}});if(!response.ok)throw Error(response.status===409?'A despesa foi alterada por outra pessoa. Atualize.':response.status===403?'Você não tem permissão nesta filial.':'Confira os campos.');return response.json();};
 useEffect(()=>{call('?month='+month).then(data=>{setRows(data.items);setTotal(data.totalCents);setError('');}).catch(cause=>setError((cause as Error).message));},[company,month,refresh]);
 function open(row?:ExpenseView){setFormError('');setNotice('');setDraft(row?{month:row.month,category:row.category,description:row.description,amount:(row.amountCents/100).toFixed(2).replace('.',',')}:{month,category:'outros',description:'',amount:''});setEditor({row});}
 async function save(event:FormEvent){event.preventDefault();if(!editor)return;const amountCents=moneyToCents(draft.amount);if(!amountCents){setFormError('Informe o valor.');return;}setBusy(true);setFormError('');
  try{const body={month:draft.month,category:draft.category,description:draft.description,amountCents};await call(editor.row?'/'+editor.row.id:'',{method:editor.row?'PATCH':'POST',body:JSON.stringify(editor.row?{...body,version:editor.row.version}:body)});setEditor(null);setNotice('Despesa salva.');setRefresh(value=>value+1);}
  catch(cause){setFormError((cause as Error).message);}finally{setBusy(false);}}
 async function archive(row:ExpenseView){if(!window.confirm('Remover a despesa "'+row.description+'" do resultado? Ela fica arquivada no histórico.'))return;try{await call('/'+row.id+'/archive',{method:'POST',body:JSON.stringify({version:row.version})});setRefresh(value=>value+1);}catch(cause){setError((cause as Error).message);}}
 return <section className="nf-panel"><div className="nf-section-heading"><h2>Despesas — {name}</h2>{canWrite&&<button className="nf-primary" onClick={()=>open()}>Nova despesa</button>}</div>
  <div className="nf-filter-bar"><label>Mês<input type="month" value={month} onChange={event=>setMonth(event.target.value)}/></label><span/><strong>Total: {money(total)}</strong></div>
  {error&&!editor&&<p role="alert" className="nf-error">{error}</p>}{notice&&<p role="status" className="nf-admin-success">{notice}</p>}
  {!rows.length?<p className="nf-muted">Nenhuma despesa lançada neste mês.</p>:<ul className="nf-property-list">{rows.map(row=><li key={row.id}><div><strong>{row.description}</strong><span className="nf-badge">{expenseCategoryNames[row.category]}</span></div><p>{money(row.amountCents)} · {monthLabel(row.month)} · lançada por {row.createdBy}</p>
   {canWrite&&<div className="nf-crm-row-actions"><button type="button" className="nf-secondary" onClick={()=>open(row)}>Editar</button><button type="button" className="nf-secondary" onClick={()=>void archive(row)}>Remover</button></div>}</li>)}</ul>}
  <Modal open={Boolean(editor)} title={editor?.row?'Editar despesa':'Nova despesa — '+name} busy={busy} size="compact" onClose={()=>setEditor(null)}>
   <form className="nf-form" onSubmit={save}><fieldset disabled={busy}><div className="nf-admin-grid">
    <label>Mês de competência<input type="month" required value={draft.month} onChange={event=>setDraft({...draft,month:event.target.value})}/></label>
    <label>Categoria<select value={draft.category} onChange={event=>setDraft({...draft,category:event.target.value})}>{expenseCategories.map(value=><option key={value} value={value}>{expenseCategoryNames[value]}</option>)}</select></label></div>
    <label>Descrição<input required minLength={2} maxLength={200} value={draft.description} onChange={event=>setDraft({...draft,description:event.target.value})}/></label>
    <label>Valor (R$)<input required inputMode="decimal" maxLength={20} value={draft.amount} onChange={event=>setDraft({...draft,amount:maskMoney(event.target.value)})} onBlur={event=>setDraft({...draft,amount:finishMoney(event.target.value)})}/></label>
    {formError&&<p role="alert" className="nf-error">{formError}</p>}
    <div className="nf-admin-actions"><button type="button" className="nf-secondary" onClick={()=>setEditor(null)}>Cancelar</button><button className="nf-primary">{busy?'Salvando…':'Salvar despesa'}</button></div></fieldset></form>
  </Modal>
 </section>;
}
