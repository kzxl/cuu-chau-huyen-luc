import { hash32 } from './catalog.js';
import { deriveOpponentSeals } from './support-seals.js';

export const DOMAIN_DEFS = Object.freeze(Object.fromEntries([
  ['sword','Kiếm Vực','Kiếm ý gia tăng sát thương mỗi lượt.'],['body','Thể Vực','Thể phách giảm sát thương nhận vào.'],['alchemy','Đan Vực','Đan khí hồi phục sinh lực.'],['thunder','Lôi Vực','Lôi lực gây thêm chấn động.'],['formation','Trận Vực','Trận thế gây sát thương lên toàn địch.'],['demon','Ma Vực','Ma khí bào mòn sinh lực địch.'],['default','Đạo Vực','Đạo ý tăng sức mạnh chiến đấu.'],
].map(([code,nameVi,descVi])=>[code,Object.freeze({code,nameVi,durationTurns:3,descVi})])));
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const sealCount=x=>Array.isArray(x)?x.length:Object.values(x||{}).reduce((n,v)=>n+(Array.isArray(v)?v.length:0),0);
export function simulateTurnBattle({ seed='',playerName='Ngươi',playerPower=50,playerMaxHp=120,playerStartHp=null,playerDefense=null,attackMods=null,equippedSkills=[],skillSeals={},daoPath='',enemies=[],enemyDefense=null,monsterMods=null,isBoss=false,isNpc=false,realmTier=0,legacyWin=null }={}) {
  const totalSeals=sealCount(skillSeals), elite=isBoss||isNpc||enemies.some(e=>e.isBoss||e.elite);
  const scale=elite?1+Math.min(.45,Math.max(0,(equippedSkills.length-3)*.08)+totalSeals*.03):1;
  const p={hp:clamp(Number(playerStartHp??playerMaxHp),0,playerMaxHp),maxHp:playerMaxHp,shield:0,battleQi:40,domainCharge:0,domain:null,buffs:{regen:0,sword_intent:0},debuffs:{burn:0,poison:0,shock:0,shred:0,void_mark:0}};
  const foes=(enemies.length?enemies:[{id:'enemy-1',nameVi:'Yêu thú',glyph:'妖',hp:Math.max(35,playerPower*1.8),power:Math.max(12,playerPower*.55)}]).map((e,i)=>({...e,id:e.id??`enemy-${i+1}`,nameVi:e.nameVi??'Địch thủ',glyph:e.glyph??'妖',maxHp:e.maxHp??e.hp??100,hp:e.hp??100,shield:e.shield??0,power:(e.power??playerPower*.55)*scale,debuffs:{burn:0,poison:0,shock:0,shred:0,void_mark:0,...e.debuffs},seals:e.seals??deriveOpponentSeals({seed:`${seed}:${e.id??i}`,monsterMods:e.mods??monsterMods,isBoss:e.isBoss??isBoss,realmTier,daoPath:e.daoPath??daoPath,isNpc:e.isNpc??isNpc}),cooldown:0}));
  const beats=[], cds=Object.create(null); let enemyCharge=0, enemyDomain=null, turn=0;
  const snapshot=()=>foes.map(e=>({id:e.id,nameVi:e.nameVi,hp:e.hp,maxHp:e.maxHp,shield:e.shield,debuffs:{...e.debuffs}}));
  function beat(side,kind,text,extra={}){ beats.push({turn,side,kind,mode:extra.mode??'combat',vfx:extra.vfx??kind,glyph:extra.glyph??'✦',skillCode:extra.skillCode??null,skillName:extra.skillName??'',isAuto:!!extra.isAuto,isCrit:false,text,outcome:extra.outcome??kind,hits:extra.hits??1,attackerIds:extra.attackerIds??[],playerHp:p.hp,playerShield:p.shield,playerDamage:extra.playerDamage??0,playerHeal:extra.playerHeal??0,playerBuffs:{...p.buffs},playerDebuffs:{...p.debuffs},enemyStates:snapshot(),triggeredSeals:extra.triggeredSeals??[],domainEvent:extra.domainEvent??null}); }
  function damageEnemy(e,amount){let d=Math.max(1,Math.round(amount*(1+.15*Math.max(0,turn-12))));let absorb=Math.min(e.shield,d);e.shield-=absorb;d-=absorb;e.hp=Math.max(0,e.hp-d);return d;}
  while(turn<20 && p.hp>0 && foes.some(e=>e.hp>0)) {
    turn++; p.battleQi=Math.min(80,p.battleQi+5); if(p.buffs.regen){const h=Math.min(p.maxHp-p.hp,p.buffs.regen);p.hp+=h;}
    const living=foes.filter(e=>e.hp>0); const sealIds=Object.values(skillSeals).flat();
    const active=(equippedSkills||[]).map(s=>typeof s==='string'?{code:s,nameVi:s}:s).filter(s=>(cds[s.code]||0)<=0);
    const skill=active.find(s=>/heal|shield|guard|breath|spring/i.test(s.code)&&p.hp<p.maxHp*.55)||active[0]||null;
    if(skill?.targeting==='support'||/heal|shield|guard/i.test(skill?.code||'')) {const h=Math.min(p.maxHp-p.hp,Math.max(8,playerPower*.55));p.hp+=h;p.domainCharge=Math.min(100,p.domainCharge+25);cds[skill.code]=3;beat('player','skill',`${playerName} thi triển ${skill.nameVi??skill.code}, hồi ${h} HP.`,{skillCode:skill.code,skillName:skill.nameVi,playerHeal:h});}
    else {
      const chain=sealIds.includes('chain_aoe'), multi=sealIds.includes('multistrike'), concentrated=sealIds.includes('concentrated');
      const targets=chain?living.slice(0,3):[living[0]]; let dealt=0; const triggered=[];
      for(const target of targets){let n=playerPower*(1+(turn>12?.15*(turn-12):0)); if(sealIds.includes('qi_surge')&&p.battleQi>=8){p.battleQi-=8;n*=1.38;triggered.push('qi_surge');} if(concentrated)n*=1.45; if(chain)n*=.75;
        const hits=multi?2:1; for(let i=0;i<hits;i++){const d=damageEnemy(target,n*(multi?.62:1));dealt+=d;}
        if(sealIds.includes('convert_fire'))target.debuffs.burn+=1; if(sealIds.includes('convert_thunder'))target.debuffs.shock+=1; if(sealIds.includes('convert_void'))target.debuffs.void_mark+=1;
        if(sealIds.includes('detonate_ailment')&&(target.debuffs.burn||target.debuffs.poison)){const stacks=target.debuffs.burn+target.debuffs.poison;dealt+=damageEnemy(target,playerPower*1.8*stacks);target.debuffs.burn=0;target.debuffs.poison=0;triggered.push('detonate_ailment');}
      }
      if(sealIds.includes('life_leech'))p.hp=Math.min(p.maxHp,p.hp+Math.round(dealt*.1)); if(sealIds.includes('fortify_shield'))p.shield+=Math.round(dealt*.25);
      p.domainCharge=Math.min(100,p.domainCharge+25+(triggered.length?12:0)); if(p.domainCharge>=100&&!p.domain){const d=DOMAIN_DEFS[daoPath]??DOMAIN_DEFS.default;p.domain={...d,turnsLeft:3};beat('player','domain',`${d.nameVi} khai mở.`,{domainEvent:{side:'player',code:d.code}});}
      if(skill){cds[skill.code]=Math.max(1,Number(skill.cooldown)||2);}
      beat('player','attack',`${playerName} gây ${dealt} sát thương.`,{skillCode:skill?.code,skillName:skill?.nameVi,isAuto:!skill,hits:multi?2:1,attackerIds:[...new Set(targets.map(e=>e.id))],triggeredSeals:triggered});
    }
    if(foes.every(e=>e.hp<=0))break;
    for(const e of foes.filter(x=>x.hp>0)) {
      if(e.debuffs.shock>=3){e.debuffs.shock=0;beat('enemy','stun',`${e.nameVi} bị choáng, mất lượt.`);continue;}
      let d=e.power*(1+(turn>12?.15*(turn-12):0)); if(p.debuffs.shred)d*=1+p.debuffs.shred*.12;
      const absorbed=Math.min(p.shield,Math.round(d));p.shield-=absorbed;p.hp=Math.max(0,p.hp-(Math.round(d)-absorbed));beat('enemy','attack',`${e.nameVi} đánh gây ${Math.round(d)-absorbed} sát thương.`,{playerDamage:Math.round(d)-absorbed,attackerIds:[e.id]});
      if(e.seals.includes('convert_fire'))p.debuffs.burn++;
      if(e.seals.includes('convert_thunder'))p.debuffs.shock++;
      if(e.seals.includes('convert_void'))p.debuffs.void_mark++;
      if(e.seals.includes('concentrated'))p.debuffs.shred=Math.min(3,p.debuffs.shred+1);
      if(e.seals.includes('fortify_shield'))e.shield+=Math.round(d*.25);
      if(e.seals.includes('life_leech'))e.hp=Math.min(e.maxHp,e.hp+Math.round(d*.1));
      if(sealIds.includes('counter_strike'))damageEnemy(e,playerPower*.45);
      if(e.seals.includes('counter_strike')){const cd=damageEnemy(e,e.power*.35);p.hp=Math.max(0,p.hp-cd);beat('enemy','counter',`${e.nameVi} phản kích gây ${cd} sát thương.`,{isAuto:true,triggeredSeals:['counter_strike'],playerDamage:cd});}
      if(p.hp<=0)break;
    }
    if(p.domain){p.domain.turnsLeft--;if(p.domain.code==='alchemy')p.hp=Math.min(p.maxHp,p.hp+8);if(p.domain.turnsLeft<=0)p.domain=null;}
    if(foes.some(e=>e.hp>0&&(e.isBoss||e.seals.length>=2||isNpc&&realmTier>=2))){enemyCharge=Math.min(100,enemyCharge+25);if(enemyCharge>=100){const d=DOMAIN_DEFS[daoPath]??DOMAIN_DEFS.default;enemyDomain={...d,turnsLeft:3};beat('enemy','domain',`Đối thủ khai mở ${d.nameVi}.`,{domainEvent:{side:'enemy',code:d.code}});enemyCharge=0;}}
    if(enemyDomain){if(enemyDomain.code==='formation'||enemyDomain.code==='demon')p.hp=Math.max(0,p.hp-8);enemyDomain.turnsLeft--;if(enemyDomain.turnsLeft<=0)enemyDomain=null;}
    for(const k of Object.keys(cds))cds[k]=Math.max(0,cds[k]-1);
  }
  const simWin=foes.every(e=>e.hp<=0), win=legacyWin==null?simWin:Boolean(legacyWin);
  if(legacyWin!=null&&win!==simWin)beat('system','verdict',win?'Kết quả trận đấu được xác nhận thắng.':'Kết quả trận đấu được xác nhận bại.',{outcome:win?'win':'loss'});
  return {turns:turn,beats,win,simWin,playerStartHp:Number(playerStartHp??playerMaxHp),playerEndHp:p.hp,playerMaxHp,playerEndShield:p.shield,enemyEndHp:foes.map(e=>e.hp),playerDomain:p.domain,enemyDomain,opponentSeals:foes.map(e=>e.seals),summaryVi:win?'Đạo hữu chiến thắng.':'Trận chiến khép lại.'};
}
