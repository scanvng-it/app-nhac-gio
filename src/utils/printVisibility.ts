import type { Member } from '../types/genealogy';
export const isPrintVisible = (member: Pick<Member, 'hien_thi_in'>) => member.hien_thi_in !== false;
/** Tập dữ liệu riêng để vẽ cây; dữ liệu gốc và các liên kết trong DB không bị sửa. */
export function membersForDisplay(input: Member[]): Member[] {
 const members=input; const byId=new Map(members.map(m=>[m.id,m])); const visible=new Set(members.filter(isPrintVisible).map(m=>m.id));
 const nearest=(start:string):string=>{let cur=byId.get(start);const seen=new Set<string>();while(cur&&!visible.has(cur.id)&&!seen.has(cur.id)){seen.add(cur.id);cur=cur.id_bo?byId.get(cur.id_bo):undefined;}return cur&&visible.has(cur.id)?cur.id:'';};
 return members.filter(isPrintVisible).map(member=>{let next=member;
  if(member.id_bo&&!visible.has(member.id_bo)){const anchor=nearest(member.id_bo);if(anchor)next={...next,id_bo:anchor};else{const mother=member.id_me?byId.get(member.id_me):undefined;const wives=members.filter(w=>w.vai_tro==='vo_dau'&&w.id_chong===member.id_bo&&visible.has(w.id));const motherIsWife=mother?.vai_tro==='vo_dau'&&String(mother.id_chong||'').trim()===String(member.id_bo||'').trim();const parentWoman=motherIsWife&&mother&&visible.has(mother.id)?mother:!member.id_me&&wives.length===1?wives[0]:undefined;next=parentWoman?{...next,id_bo:parentWoman.id}:{...next,id_bo:'',hien_thi_goc:true};}}
  if(member.id_me&&!visible.has(member.id_me)){const mother=byId.get(member.id_me);if(mother?.vai_tro==='vo_dau'&&String(mother.id_chong||'').trim()===String(member.id_bo||'').trim())next={...next,hang_me:mother.thu_tu||999};}
  if(member.vai_tro==='vo_dau'){const husband=member.id_chong?byId.get(member.id_chong):undefined;if(!husband||!visible.has(husband.id)){const parentId=husband?.id_bo||member.id_bo;const anchor=parentId?nearest(parentId):'';next=anchor?{...next,id_chong:'',id_bo:anchor}:{...next,vai_tro:'con_gai',id_chong:'',id_bo:'',hien_thi_goc:true};}}
  return next;});
}
export const membersForTree=membersForDisplay; export const membersForPrint=membersForDisplay;
