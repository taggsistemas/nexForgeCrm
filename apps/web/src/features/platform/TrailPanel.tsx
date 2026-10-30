import {useEffect,useState,type FormEvent} from 'react';
import {Modal} from '../../components/Modal';
import {downloadXlsx} from '../../components/ReportTable';
import {trailKindNames,trailOutcomeNames,trailRetentionDays,type TrailDetailView,type TrailItemView} from '../../../../../packages/contracts/src/trail';
type Page={items:TrailItemView[];total:number;page:number;pageSize:number};
const when=(value:string)=>new Date(value).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'medium'});
const today=()=>new Date(Date.now()-3*3600000).toISOString().slice(0,10);
const daysAgo=(days:number)=>new Date(Date.now()-3*3600000-days*86400000).toISOString().slice(0,10);
async function get<T>(path:string):Promise<T>{
 const response=await fetch('/api/v1/taggmaster'+path,{credentials:'same-origin',cache:'no-store'});
 if(!response.ok)throw Error(response.status===401?'Sessão master expirada. Entre novamente.':response.status===400?'Confira o período e os filtros.':'Não foi possível consultar o rastreamento.');
 return response.json();
}
/** TAGG-only activity trail: who accessed or changed what, when, from where and with which result. Kept for one year. */
export function TrailPanel({onUnauthorized}:{onUnauthorized:()=>void}){
 const [tenants,setTenants]=useState<{id:string;name:string}[]>([]),[filters,setFilters]=useState({tenantId:'',user:'',kind:'',outcome:'',from:daysAgo(7),to:today(),search:''}),[applied,setApplied]=useState(filters),[page,setPage]=useState(1);
 const [enabled,setEnabled]=useState(false),[data,setData]=useState<Page|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState(''),[detail,setDetail]=useState<{record:TrailDetailView;companyName:string}|null>(null),[exporting,setExporting]=useState(false);
 const query=(values:typeof filters,number:number)=>'?'+new URLSearchParams({page:String(number),...Object.fromEntries(Object.entries(values).filter(([,value])=>value))});
 // Loaded only on request, so opening the master portal never queries the trail.
 useEffect(()=>{if(!enabled)return;get<{items:{id:string;name:string}[]}>('/trail/tenants').then(result=>setTenants(result.items)).catch(()=>{});},[enabled]);
 useEffect(()=>{if(!enabled)return;let active=true;setLoading(true);setError('');get<Page>('/trail'+query(applied,page)).then(result=>{if(active)setData(result);}).catch(cause=>{if(!active)return;setError((cause as Error).message);if((cause as Error).message.startsWith('Sessão'))onUnauthorized();}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[enabled,applied,page]);
 function search(event:FormEvent){event.preventDefault();if(filters.from&&filters.to&&filters.to<filters.from){setError('A data final deve ser posterior à inicial.');return;}setPage(1);setApplied({...filters});}
 async function open(id:string){try{setDetail(await get('/trail/'+id));}catch(cause){setError((cause as Error).message);}}
 async function exportAll(){setExporting(true);setError('');
  try{const rows:TrailItemView[]=[];for(let number=1;number<=40;number++){const result=await get<Page>('/trail'+query(applied,number));rows.push(...result.items);if(number*result.pageSize>=result.total)break;}
   downloadXlsx('rastreamento-'+(applied.from||'inicio')+'-a-'+(applied.to||today())+'.xlsx','Rastreamento',[{key:'c1',label:'Data e hora',kind:'datetime'},{key:'c2',label:'Tipo',kind:'text'},{key:'c3',label:'Cliente',kind:'text'},{key:'c4',label:'Usuário',kind:'text'},{key:'c5',label:'E-mail / identificação',kind:'text'},{key:'c6',label:'Ação',kind:'text'},{key:'c7',label:'Rota',kind:'text'},{key:'c8',label:'Registros',kind:'text'},{key:'c9',label:'Resultado',kind:'text'},{key:'c10',label:'Código',kind:'text'},{key:'c11',label:'Status HTTP',kind:'number'},{key:'c12',label:'IP',kind:'text'},{key:'c13',label:'Duração (ms)',kind:'number'}],
    rows.map(row=>[row.at,trailKindNames[row.kind],row.tenantName,row.actorName,row.actorEmail||row.identifier,row.action,row.method+' '+row.route,row.entityIds.join(', '),trailOutcomeNames[row.outcome],row.errorCode,row.status,row.ip,row.durationMs]));}
  catch(cause){setError((cause as Error).message);}finally{setExporting(false);}}
 const set=(key:keyof typeof filters,value:string)=>setFilters(current=>({...current,[key]:value}));
 return <section className="master-card" aria-labelledby="trail-title">
  <div className="master-section-heading"><div><h2 id="trail-title">Rastreamento</h2><p className="master-intro">Quem acessou ou alterou o quê, quando, de onde e com qual resultado. Senhas, tokens e chaves nunca são gravados. Registros guardados por {trailRetentionDays} dias.</p></div>
   {enabled?<button type="button" disabled={!data?.total||exporting} onClick={()=>void exportAll()}>{exporting?'Exportando…':'Exportar Excel'}</button>:<button type="button" onClick={()=>setEnabled(true)}>Consultar rastreamento</button>}</div>
  {enabled&&<>
  <form className="master-trail-filters" onSubmit={search}>
   <label>Cliente<select value={filters.tenantId} onChange={event=>set('tenantId',event.target.value)}><option value="">Todos</option>{tenants.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
   <label>Usuário (nome ou e-mail)<input maxLength={120} value={filters.user} onChange={event=>set('user',event.target.value)}/></label>
   <label>Tipo<select value={filters.kind} onChange={event=>set('kind',event.target.value)}><option value="">Todos</option>{Object.entries(trailKindNames).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label>
   <label>Resultado<select value={filters.outcome} onChange={event=>set('outcome',event.target.value)}><option value="">Todos</option>{Object.entries(trailOutcomeNames).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label>
   <label>De<input type="date" value={filters.from} onChange={event=>set('from',event.target.value)}/></label><label>Até<input type="date" value={filters.to} onChange={event=>set('to',event.target.value)}/></label>
   <label>Rota ou parte dela<input maxLength={120} value={filters.search} placeholder="ex.: orders, suppliers" onChange={event=>set('search',event.target.value)}/></label>
   <button type="submit">Buscar</button></form>
  {error&&<p role="alert" className="master-feedback master-error">{error}</p>}
  {loading&&!data?<p role="status">Carregando rastreamento…</p>:!data?.items.length?<p>Nenhum registro neste filtro.</p>:<>
   <p className="master-intro">{data.total} registro(s)</p>
   <div className="master-table-scroll"><table className="master-table"><thead><tr><th>Data e hora</th><th>Cliente</th><th>Usuário</th><th>Ação</th><th>Resultado</th><th>IP</th><th><span className="nf-sr-only">Detalhes</span></th></tr></thead>
    <tbody>{data.items.map(row=><tr key={row.id} className={row.outcome==='ok'?'':'is-refused'}><td>{when(row.at)}<small>{trailKindNames[row.kind]}</small></td><td>{row.tenantName||'—'}</td><td>{row.actorName}<small>{row.actorEmail||row.identifier}</small></td>
     <td>{row.action}<small>{row.method} {row.route}</small></td><td>{trailOutcomeNames[row.outcome]}<small>{row.status}{row.errorCode?' · '+row.errorCode:''}</small></td><td>{row.ip||'—'}</td><td><button type="button" onClick={()=>void open(row.id)}>Detalhes</button></td></tr>)}</tbody></table></div>
   <div className="master-pagination"><button type="button" disabled={page<=1||loading} onClick={()=>setPage(value=>value-1)}>Anterior</button><span>Página {page}</span><button type="button" disabled={page*data.pageSize>=data.total||loading} onClick={()=>setPage(value=>value+1)}>Próxima</button></div></>}
  </>}
  {detail&&<Modal open title="Detalhes do registro" onClose={()=>setDetail(null)}>
   {detail&&<dl className="master-trail-detail">
    {([['Data e hora',when(detail.record.at)],['Tipo',trailKindNames[detail.record.kind]],['Cliente',detail.record.tenantName||'—'],['Empresa',detail.companyName||'—'],['Usuário',detail.record.actorName+(detail.record.actorEmail?' · '+detail.record.actorEmail:'')],['Identificação informada',detail.record.identifier||'—'],
     ['Ação',detail.record.action],['Requisição',detail.record.method+' '+detail.record.path],['Registros envolvidos',detail.record.entityIds.join(', ')||'—'],['Resultado',trailOutcomeNames[detail.record.outcome]+' · HTTP '+detail.record.status+(detail.record.errorCode?' · '+detail.record.errorCode:'')],['IP',detail.record.ip||'—'],['Navegador / aparelho',detail.record.userAgent||'—'],['Duração',detail.record.durationMs+' ms']] as [string,string][]).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    {detail.record.query!==null&&<div><dt>Filtros da consulta</dt><dd><pre>{JSON.stringify(detail.record.query,null,2)}</pre></dd></div>}
    {detail.record.body!==null&&<div><dt>Dados enviados (segredos mascarados)</dt><dd><pre>{JSON.stringify(detail.record.body,null,2)}</pre></dd></div>}
   </dl>}
  </Modal>}
 </section>;
}
