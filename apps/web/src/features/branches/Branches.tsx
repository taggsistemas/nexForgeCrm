import {useEffect,useState,type FormEvent} from 'react';
import {Modal} from '../../components/Modal';
import type {BranchView} from '../../../../../packages/contracts/src/branches';
type Account={companies:{id:string;name:string}[];permissions?:string[]};
const reasons:Record<string,string>={DUPLICATE_NAME:'Já existe uma filial com esse nome.',LAST_BRANCH:'A última filial ativa não pode ser desativada.'};
export async function branchCall(path:string,options:RequestInit={}){
 const response=await fetch('/api/v1/branches'+path,{...options,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json',...options.headers}});
 if(!response.ok){const data=await response.json().catch(()=>({}));throw Error(data.code==='BRANCH_RULE_REJECTED'?reasons[data.reason]??'Ação não permitida.':response.status===409?'A filial foi alterada por outra pessoa. Atualize a lista.':response.status===403?'Você não tem permissão para esta operação.':'Confira os campos e tente novamente.');}
 return response.json();
}
/** Branches of the client: the administrator creates, renames and (de)activates them. Users are linked to branches in "Usuários e equipes". */
export function Branches({account,onChanged}:{account:Account;onChanged:()=>void}){
 const [rows,setRows]=useState<BranchView[]>([]),[loading,setLoading]=useState(true),[refresh,setRefresh]=useState(0),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [editor,setEditor]=useState<{row?:BranchView}|null>(null),[name,setName]=useState(''),[copyFrom,setCopyFrom]=useState(''),[busy,setBusy]=useState(false),[formError,setFormError]=useState('');
 useEffect(()=>{setLoading(true);branchCall('').then(data=>{setRows(data.items);setError('');}).catch(cause=>setError((cause as Error).message)).finally(()=>setLoading(false));},[refresh]);
 function open(row?:BranchView){setFormError('');setNotice('');setName(row?.name??'');setCopyFrom('');setEditor({row});}
 async function save(event:FormEvent){event.preventDefault();if(!editor)return;setBusy(true);setFormError('');
  try{if(editor.row){await branchCall('/'+editor.row.id,{method:'PATCH',body:JSON.stringify({version:editor.row.version,name})});setNotice('Filial renomeada.');}
   else{const created=await branchCall('',{method:'POST',body:JSON.stringify({name,copyCatalogFrom:copyFrom||null})});setNotice('Filial '+created.name+' criada'+(created.copiedProducts?' com '+created.copiedProducts+' itens de catálogo copiados':'')+'. Vincule os usuários em "Usuários e equipes".');}
   setEditor(null);setRefresh(value=>value+1);onChanged();}catch(cause){setFormError((cause as Error).message);}finally{setBusy(false);}}
 async function toggle(row:BranchView){
  if(row.active&&!window.confirm('Desativar a filial '+row.name+'? Ninguém conseguirá acessar os dados dela até reativar. Nada é apagado.'))return;
  try{await branchCall('/'+row.id,{method:'PATCH',body:JSON.stringify({version:row.version,active:!row.active})});setNotice(row.active?'Filial desativada.':'Filial reativada.');setRefresh(value=>value+1);onChanged();}catch(cause){setError((cause as Error).message);}
 }
 return <section className="nf-crm nf-branches">
  <div className="nf-crm-toolbar"><p className="nf-muted">Cada filial tem seus próprios cadastros, catálogo, estoque, pedidos e dados da empresa (CNPJ e logotipo dos documentos). Funcionários só veem a filial em que estão vinculados.</p><button className="nf-primary" onClick={()=>open()}>Nova filial</button></div>
  {error&&!editor&&<p role="alert" className="nf-error">{error}</p>}{notice&&<p role="status" className="nf-admin-success">{notice}</p>}
  <section className="nf-panel"><div className="nf-section-heading"><h2>Filiais</h2><span>{rows.length} filial(is)</span></div>
   {loading?<p role="status">Carregando filiais…</p>:<ul className="nf-property-list">{rows.map(row=><li key={row.id}><div><strong>{row.name}</strong><span className="nf-badge">{row.active?'Ativa':'Inativa'}</span></div><p>{row.users} usuário(s) vinculado(s)</p>
    <div className="nf-crm-row-actions"><button type="button" className="nf-secondary" onClick={()=>open(row)}>Renomear</button><button type="button" className="nf-secondary" onClick={()=>void toggle(row)}>{row.active?'Desativar':'Reativar'}</button></div></li>)}</ul>}</section>
  <Modal open={Boolean(editor)} title={editor?.row?'Renomear filial':'Nova filial'} busy={busy} size="compact" onClose={()=>setEditor(null)}>
   <form className="nf-form" onSubmit={save}><fieldset disabled={busy}>
    <label>Nome da filial<input required minLength={2} maxLength={160} value={name} onChange={event=>setName(event.target.value)}/></label>
    {!editor?.row&&<label>Copiar catálogo e tabela geral de preços de<select value={copyFrom} onChange={event=>setCopyFrom(event.target.value)}><option value="">Não copiar (catálogo vazio)</option>{account.companies.map(company=><option key={company.id} value={company.id}>{company.name}</option>)}</select></label>}
    {!editor?.row&&<p className="nf-field-hint">Depois de criar, preencha os dados da empresa da filial (CNPJ, endereço e logotipo) em "Dados da empresa" com a filial selecionada no topo.</p>}
    {formError&&<p role="alert" className="nf-error">{formError}</p>}
    <div className="nf-admin-actions"><button type="button" className="nf-secondary" onClick={()=>setEditor(null)}>Cancelar</button><button className="nf-primary">{busy?'Salvando…':'Salvar'}</button></div></fieldset></form>
  </Modal>
 </section>;
}
