import {useEffect,useId,useRef,useState} from 'react';
export type RecordOption={id:string;name:string};
/**
 * Accessible single-choice combobox: the typed text searches and the results appear right below to tap or pick with arrows + Enter.
 * The chosen record stays in the field; typing again clears it. While text is typed without a choice the field reports itself invalid,
 * so the form cannot be submitted with a search term but no linked record.
 */
export function RecordPicker<T extends RecordOption>({label,search,value,onChange,describe,placeholder='Digite parte do nome',emptyText='Nenhum cadastro encontrado.',required=false}:{label:string;search:(text:string,signal:AbortSignal)=>Promise<T[]>;value:T|null;onChange:(item:T|null)=>void;describe?:(item:T)=>string;placeholder?:string;emptyText?:string;required?:boolean}){
 const [text,setText]=useState(value?.name??''),[items,setItems]=useState<T[]>([]),[open,setOpen]=useState(false),[active,setActive]=useState(0),[loading,setLoading]=useState(false),id=useId(),box=useRef<HTMLDivElement>(null),input=useRef<HTMLInputElement>(null);
 const typing=value?'':text.trim();
 useEffect(()=>{setText(value?.name??'');},[value?.id]);
 useEffect(()=>{if(!open)return;const controller=new AbortController();setLoading(true);const timer=setTimeout(()=>search(typing,controller.signal).then(rows=>{setItems(rows);setActive(0);}).catch(()=>{}).finally(()=>{if(!controller.signal.aborted)setLoading(false);}),250);return()=>{controller.abort();clearTimeout(timer);};},[typing,open]);
 useEffect(()=>{input.current?.setCustomValidity(!value&&text.trim()?'Toque em um cadastro da lista para vincular.':'');},[value,text]);
 useEffect(()=>{const close=(event:MouseEvent|TouchEvent)=>{if(!box.current?.contains(event.target as Node))setOpen(false);};document.addEventListener('mousedown',close);document.addEventListener('touchstart',close);return()=>{document.removeEventListener('mousedown',close);document.removeEventListener('touchstart',close);};},[]);
 function choose(item:T|undefined){if(!item)return;onChange(item);setText(item.name);setOpen(false);}
 return <div className="nf-picker" ref={box}><label htmlFor={id+'-input'}>{label}</label>
  <input ref={input} id={id+'-input'} role="combobox" aria-expanded={open} aria-controls={id+'-list'} aria-autocomplete="list" aria-activedescendant={open&&items[active]?id+'-'+items[active]!.id:undefined} autoComplete="off" required={required} maxLength={80} value={text} placeholder={placeholder}
   onFocus={()=>setOpen(true)} onChange={event=>{setText(event.target.value);if(value)onChange(null);setOpen(true);}}
   onKeyDown={event=>{if(event.key==='ArrowDown'){event.preventDefault();setOpen(true);setActive(current=>Math.min(current+1,Math.max(0,items.length-1)));}else if(event.key==='ArrowUp'){event.preventDefault();setActive(current=>Math.max(0,current-1));}else if(event.key==='Enter'){if(open&&items.length){event.preventDefault();choose(items[active]);}}else if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();setOpen(false);}}}/>
  {value&&<small className="nf-picker-chosen">Vinculado: {value.name}</small>}
  {open&&<ul id={id+'-list'} role="listbox" aria-label={label} className="nf-picker-list">{loading&&!items.length?<li className="nf-picker-empty" role="presentation">Buscando…</li>:!items.length?<li className="nf-picker-empty" role="presentation">{emptyText}</li>:
   items.map((item,index)=><li key={item.id} id={id+'-'+item.id} role="option" aria-selected={item.id===value?.id} className={'nf-picker-record'+(index===active?' is-active':'')} onMouseDown={event=>{event.preventDefault();choose(item);}} onMouseEnter={()=>setActive(index)}><span>{item.name}</span>{describe&&describe(item)?<small>{describe(item)}</small>:null}</li>)}</ul>}
 </div>;
}
