/** Activity trail: every API request (who, when, where, what and the result), kept for one year and visible only to TAGG. */
export const trailRetentionDays=365;
export const trailOutcomes=['ok','negado','nao_encontrado','conflito','invalido','erro'] as const;
export type TrailOutcome=typeof trailOutcomes[number];
export const trailOutcomeNames:Readonly<Record<TrailOutcome,string>>={ok:'Concluído',negado:'Negado',nao_encontrado:'Não encontrado',conflito:'Conflito',invalido:'Recusado (dados inválidos)',erro:'Erro no servidor'};
export const trailKinds=['consulta','alteracao','acesso'] as const;
export type TrailKind=typeof trailKinds[number];
export const trailKindNames:Readonly<Record<TrailKind,string>>={consulta:'Consulta',alteracao:'Alteração',acesso:'Login / sessão'};
export interface TrailItemView {id:string;at:string;kind:TrailKind;actorType:'usuario'|'master'|'anonimo';actorId:string|null;actorName:string;actorEmail:string;identifier:string;tenantId:string|null;tenantName:string;companyId:string|null;
 method:string;route:string;action:string;entityIds:string[];status:number;outcome:TrailOutcome;errorCode:string;ip:string;durationMs:number}
export interface TrailDetailView extends TrailItemView {path:string;userAgent:string;query:unknown;body:unknown}
export function trailOutcome(status:number):TrailOutcome{return status<400?'ok':status===401||status===403?'negado':status===404?'nao_encontrado':status===409?'conflito':status>=500?'erro':'invalido';}
const modules:Record<string,string>={crm:'Cadastros',orders:'Pedidos',supply:'Suprimentos',catalog:'Catálogo',technical:'Ordens de serviço',tickets:'Chamados',opportunities:'Oportunidades',agenda:'Agenda',
 'field-visits':'Visitas em campo',offline:'Offline',territories:'Carteiras e territórios',indicators:'Central gerencial',auth:'Acesso',admin:'Usuários e equipes',taggmaster:'TAGG Master'};
const verbs:Record<string,string>={login:'Login',logout:'Saída',session:'Verificação de sessão',submit:'Envio',approve:'Aprovação',reject:'Devolução',deliver:'Entrega',cancel:'Cancelamento',send:'Envio ao fornecedor',receive:'Recebimento',
 invoices:'Lançamento de nota',archive:'Arquivamento',convert:'Conversão',sync:'Sincronização offline',prepare:'Preparo offline','check-in':'Check-in','check-out':'Check-out',close:'Encerramento',resolve:'Resolução',assign:'Designação',
 'first-response':'Primeiro retorno',escalate:'Escalonamento','password':'Senha',privacy:'Aceite de privacidade',reports:'Relatório',details:'Detalhamento',cost:'Custo',parts:'Peças',movements:'Movimentação de estoque',
 'company-profile':'Dados da empresa',suppliers:'Fornecedores',purchases:'Compras',stock:'Estoque',subscription:'Plano e licenças',status:'Situação',clients:'Clientes',trail:'Rastreamento'};
/** Human label such as "Pedidos · Entrega" from the HTTP method and the normalized route (ids replaced by :id). */
export function trailActionLabel(method:string,route:string){
 const parts=route.replace(/^\/api\/v1\//,'').split('/').filter(Boolean),module=parts[0]==='companies'?parts[2]:parts[0],name=modules[module??'']??module??'API';
 const last=[...parts].reverse().find(part=>part!==':id'&&part!==module&&part!=='companies')??'';
 const verb=verbs[last]??(method==='GET'?'Consulta':method==='POST'?'Criação':method==='DELETE'?'Exclusão':'Alteração');
 return name+' · '+(verbs[last]&&method==='GET'&&!['session','reports','details'].includes(last)?'Consulta de '+verb.toLocaleLowerCase('pt-BR'):verb);
}
const secret=/pass(word)?|senha|token|secret|segredo|authorization|cookie|credential|apikey|api_key|signature|assinatura|hash/i;
/** Copies request data for the trail: secrets are masked, images/long texts truncated, depth and size bounded. Never stores passwords or tokens. */
export function sanitizeForTrail(value:unknown,depth=0,key=''):unknown{
 if(secret.test(key))return '[mascarado]';
 if(value===null||value===undefined||typeof value==='number'||typeof value==='boolean')return value??null;
 if(typeof value==='string'){if(/^data:[a-z]+\/[a-z0-9.+-]+;base64,/i.test(value))return '[arquivo '+Math.round(value.length*3/4/1024)+' KB omitido]';return value.length>500?value.slice(0,500)+'… [+'+(value.length-500)+' caracteres]':value;}
 if(depth>=6)return '[conteúdo aninhado omitido]';
 if(Array.isArray(value)){const items=value.slice(0,50).map(item=>sanitizeForTrail(item,depth+1));return value.length>50?[...items,'[+'+(value.length-50)+' itens]']:items;}
 if(typeof value==='object'){const out:Record<string,unknown>={};for(const [name,item] of Object.entries(value as Record<string,unknown>).slice(0,80))out[name]=sanitizeForTrail(item,depth+1,name);return out;}
 return String(value);
}
