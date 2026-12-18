// Equipment whose physical construction differs from the generic instrument families.
// Dimensions are in feet. The model origin is on the floor, with the audience at +z.
import { MATS } from './materials.js';
import { mesh, geo, tube, finishAsset, tripodBase, lathe, anchor, pointsShape, slabGeometry, pipe } from './assetKit.js';
import { keyboardBody } from './keyboardDoubleStack.js';
import { trumpetModel } from './winds.js';

const box = (T, w, h, d) => geo(T, `catalog-box-${w}-${h}-${d}`, () => new T.BoxGeometry(w, h, d));
const cylinder = (T, r, h) => geo(T, `catalog-cylinder-${r}-${h}`, () => new T.CylinderGeometry(r, r, h, 24));
const ring = (T, r, t) => geo(T, `catalog-ring-${r}-${t}`, () => new T.TorusGeometry(r, t, 12, 48));

function frame(T, M, root, w, h, d = 1.4) {
  for (const x of [-w / 2, w / 2]) {
    root.add(tube(T, M.blackHardware, [x, 0.06, -d / 2], [x, h, -d / 2], 0.035));
    root.add(tube(T, M.blackHardware, [x, 0.06, -d / 2], [x, 0.06, d / 2], 0.04));
    root.add(tube(T, M.blackHardware, [x, 0.06, d / 2], [x, h * 0.44, -d / 2], 0.025));
  }
  root.add(tube(T, M.blackHardware, [-w / 2, h, -d / 2], [w / 2, h, -d / 2], 0.035));
}

function gong(T, M, root, large) {
  const r = large ? 1.65 : 1.25; const y = r + 0.65; const w = 2 * r + 0.55;
  frame(T, M, root, w, y + r + 0.25, 1.25);
  const disc = mesh(T, lathe(T, [[0,0.12],[r * .25,.09],[r * .7,.025],[r*.94,0],[r,.04],[r,.09]], 64), M.cymbal, 0, y, -0.42, 'BODY_gong');
  disc.rotation.x = Math.PI / 2; root.add(disc);
  for (const x of [-r*.38,r*.38]) root.add(tube(T, M.cable, [x,y+r*.9,-.42], [x,y+r+.25,-.625], .018, 10, 'RIG_suspension'));
  root.add(tube(T,M.woodMaple,[w/2-.15,.3,.32],[w/2-.15,1.45,.32],.025),mesh(T,cylinder(T,.12,.17),M.rubber,w/2-.15,1.45,.32));
}

function guitarRack(T, M, root, id) {
  const multi = /rack/.test(id); const count = multi ? 5 : 1; const w = multi ? 3.6 : 1.15;
  frame(T, M, root, w, multi ? 2.45 : 1.45, 1.1);
  for (const z of [-.28,.26]) root.add(tube(T,M.rubber,[-w/2,.38,z],[w/2,.38,z],.055,12,'RIG_padded_cradle'));
  for(let i=0;i<count;i++) {
    const x = (i-(count-1)/2)*w/count;
    for(const side of [-1,1]) root.add(tube(T,M.rubber,[x+side*.17,multi?2.38:1.4,-.55],[x+side*.17,multi?2.38:1.4,-.15],.035,10,'RIG_neck_rest'));
  }
}

function speaker(T,M,root,id) {
  const near = id === 'nearfield-monitor'; const sub = id === 'sub-box';
  const w = near ? .75 : sub ? 2 : 1.25; const h = near ? 1.1 : sub ? 1.8 : 2.15; const d = near ? .85 : sub ? 2 : 1.25;
  const y = sub ? 0 : near ? 3.2 : 4.2;
  if (!sub) root.add(tripodBase(T,M,0,0,near?.65:1.1,.95),tube(T,M.blackHardware,[0,.95,0],[0,y,0],.06,16,'RIG_speaker_pole'));
  root.add(mesh(T,box(T,w,h,d),M.tolex,0,y+h/2,0,'BODY_speaker'));
  root.add(mesh(T,box(T,w-.08,h-.08,.035),M.grille,0,y+h/2,d/2,'BODY_grille'));
  const radius = w*.36;
  for (const [r,cy] of sub ? [[radius,y+h*.5]] : [[radius,y+h*.33],[near?.1:.19,y+h*.78]]) {
    const cone=mesh(T,lathe(T,[[0,-.06],[r*.4,-.05],[r*.82,.005],[r,.035]],32),M.panelBlack,0,cy,d/2+.018,'BODY_driver'); cone.rotation.x=Math.PI/2; root.add(cone,mesh(T,ring(T,r,.018),M.rubber,0,cy,d/2+.045));
  }
  root.add(mesh(T,box(T,.18,.055,.025),M.aluminium,0,y+.12,d/2+.06),anchor(T,'CBL_IN_audio',0,y+.2,-d/2));
}

function chimes(T,M,root,id) {
  const tall = id === 'tubular-bells'; const n = tall ? 18 : 24; const w = tall ? 3.25 : 2.6; const h = tall ? 6.05 : 4.15;
  frame(T,M,root,w,h,1.15);
  for(let i=0;i<n;i++) {
    const x=(i/(n-1)-.5)*(w-.25); const len=tall?3.5-i*.092:.65-i*.016;
    root.add(tube(T,M.cable,[x,h,-.575],[x,h-.11,-.575],.008));
    root.add(mesh(T,cylinder(T,tall?.045:.018,len),tall?M.brassLacquer:M.aluminium,x,h-.11-len/2,-.575,'BODY_chime'));
  }
  if(tall) root.add(tube(T,M.blackHardware,[-w/2,.55,-.575],[w/2,.55,-.575],.05));
}

function handpan(T,M,root,id) {
  const steel=id==='steel-pan'; const r=steel?.94:.78; const y=steel?3.2:2.45;
  root.add(tripodBase(T,M,0,0,.8,.65),tube(T,M.blackHardware,[0,.65,0],[0,y-.2,0],.035));
  for(const x of [-.45,.45]) root.add(tube(T,M.blackHardware,[0,y-.4,0],[x,y-.12,0],.035));
  root.add(mesh(T,lathe(T,[[0,-.23],[r*.5,-.19],[r*.88,-.10],[r,0],[r*.93,.06],[r*.5,steel?-.03:.12],[0,steel?-.10:.15]],48),steel?M.silverPlate:M.steelBrushed,0,y,0,'BODY_pan'));
  for(let i=0;i<8;i++) {const a=i*Math.PI/4; const note=mesh(T,cylinder(T,r*.15,.015),steel?M.aluminium:M.blackHardware,Math.cos(a)*r*.64,y+.055,Math.sin(a)*r*.64,'BODY_note');root.add(note);}
}

function frameDrum(T,M,root,id) {
  const r=id==='bodhran'?.63:.75; const y=2.1;
  root.add(tripodBase(T,M,0,0,.65,.5),tube(T,M.blackHardware,[0,.5,0],[0,y-r,0],.03));
  const shell=mesh(T,new T.CylinderGeometry(r,r,.19,48,1,true),M.woodMaple,0,y,0,'BODY_shell'); shell.rotation.x=Math.PI/2;root.add(shell);
  root.add(mesh(T,new T.CircleGeometry(r,48),M.drumHead,0,y,.1,'HEAD_skin'),mesh(T,ring(T,r,.025),M.woodDark,0,y,.1));
  if(id==='bodhran') {root.add(tube(T,M.woodDark,[-r*.85,y,-.08],[r*.85,y,-.08],.023),tube(T,M.woodDark,[0,y-r*.85,-.08],[0,y+r*.85,-.08],.023));}
}

function controlPad(T,M,root,id) {
  const practice=id==='practice-pad';const w=practice?1:1.4;const y=3.1;
  root.add(tripodBase(T,M,0,0,.7,.65),tube(T,M.blackHardware,[0,.65,0],[0,y,0],.035));
  if(practice) root.add(mesh(T,cylinder(T,.48,.12),M.rubber,0,y,0,'BODY_pad'));
  else { root.add(mesh(T,box(T,w,.15,1),M.plasticBody,0,y,0,'BODY_controller'));
    for(let i=0;i<8;i++) root.add(mesh(T,box(T,.29,.04,.35),M.rubber,(i%4-1.5)*.32,y+.1,(Math.floor(i/4)-.5)*.38,'CTRL_pad'));
    root.add(mesh(T,box(T,.3,.025,.12),M.screen,.45,y+.1,-.43)); }
}

function keyboardVariant(T,M,root,id) {
  if(id==='keyboard-triple-stack') {
    const w=3.9; frame(T,M,root,w*.78,4.55,1.8);
    for(const [i,y,z] of [[0,2.5,.55],[1,3.42,.0],[2,4.35,-.55]]) {
      const body=keyboardBody(T,M,{w:i===0?w:3.5,keys:61,name:`tier_${i+1}`});body.position.set(0,y,z);root.add(body);
      for(const x of [-w*.39,w*.39]) root.add(tube(T,M.blackHardware,[x,y-.05,-.9],[x,y-.05,z+.43],.035,10,'RIG_tier_arm'));
    }
    root.rotation.y=Math.PI;
  } else {
    const y=id==='keytar'?1.1:2.8; const body=keyboardBody(T,M,{w:id==='keytar'?2.6:2.8,keys:37,name:id});
    body.position.y=y;
    if(id==='keytar') {body.rotation.x=Math.PI/2;body.rotation.z=.28;root.add(tube(T,M.blackHardware,[0,.4,0],[0,1.6,0],.035),tripodBase(T,M,0,0,.6,.4));body.add(mesh(T,box(T,1.1,.13,.23),M.plasticBody,-1.8,.1,0,'BODY_neck'));}
    else {frame(T,M,root,2.25,y,1.1);root.add(mesh(T,box(T,2.7,.08,1.2),M.blackHardware,0,y-.04,0,'RIG_shelf'));}
    root.add(body);
  }
}

function stringAccessory(T,M,root,id) {
  if(id==='guitar-case') {
    const shape=pointsShape(T,[[-.43,0],[-.62,.35],[-.48,1.2],[-.18,1.45],[-.16,3.3],[.16,3.3],[.19,1.45],[.48,1.2],[.62,.35],[.43,0]]);
    const caseBody=mesh(T,slabGeometry(T,shape,.3,.03),M.tolex,0,.18,-1.65,'BODY_case');caseBody.rotation.x=-Math.PI/2;root.add(caseBody);
    for(const z of [-.95,.2,.8]) root.add(mesh(T,box(T,.07,.08,.13),M.chrome,.37,.29,z,'HW_latch'));
    root.add(tube(T,M.blackHardware,[.53,.18,.1],[.7,.18,.1],.03),tube(T,M.blackHardware,[.7,.18,.1],[.7,.18,.5],.03),tube(T,M.blackHardware,[.7,.18,.5],[.53,.18,.5],.03));
  } else {
    const len=id==='bass-bow'?2.5:2.35;
    root.add(tube(T,M.woodDark,[0,.065,-len/2],[0,.12,len/2],.012,12,'BODY_bow'),tube(T,M.string,[0,.035,-len/2],[0,.035,len/2],.008,8,'BODY_hair'),mesh(T,box(T,.1,.07,.2),M.guitarBlack,0,.07,-len/2+.12,'BODY_frog'));
  }
}

function rotaryCabinet(T,M,root) {
  const w=2.35,h=3.35,d=1.75;
  root.add(mesh(T,box(T,w,h,d),M.woodDark,0,h/2,0,'BODY_rotary_cabinet'));
  for(const y of [.65,2.8]) for(let i=0;i<7;i++) root.add(mesh(T,box(T,w-.22,.07,.045),M.panelBlack,0,y+i*.08,d/2+.015,'BODY_louver'));
  root.add(mesh(T,box(T,w-.16,1.2,.035),M.grille,0,1.75,d/2+.02));
  for(const x of [-.87,.87]) for(const z of [-.65,.65]) root.add(mesh(T,cylinder(T,.09,.09),M.rubber,x,0,z));
}

function sousaphone(T,M,root) {
  const y=2.3,r=1.25;
  root.add(tube(T,M.blackHardware,[-.45,.08,0],[-.45,1.05,0],.05),tube(T,M.blackHardware,[.45,.08,0],[.45,1.05,0],.05));
  for(const x of [-.45,.45]) root.add(tube(T,M.rubber,[x,.08,-.5],[x,.08,.5],.05));
  root.add(mesh(T,ring(T,r,.105),M.brassLacquer,0,y,0,'BODY_wrap'));
  root.add(mesh(T,pipe(T,[[.85,3.13,0],[.45,3.73,0],[0,3.82,.1],[0,4.02,.4]],.12,{seg:40}),M.brassLacquer,0,0,0,'BODY_bell_neck'));
  const bell=mesh(T,lathe(T,[[.12,0],[.20,.24],[.40,.48],[.95,.72]],48),M.brassLacquer,0,4.02,.4,'BODY_bell');bell.rotation.x=Math.PI/2;root.add(bell);
  for(let i=0;i<3;i++) root.add(mesh(T,cylinder(T,.055,.35),M.brassLacquer,-.24+i*.15,2.05,.16,'CTRL_valve'),mesh(T,cylinder(T,.04,.03),M.keyPearl,-.24+i*.15,2.25,.16));
  root.add(mesh(T,pipe(T,[[-.5,2.0,.15],[-.7,2.5,.25],[-.2,2.9,.3]],.035),M.brassLacquer));
}

function synthModule(T,M,root,id) {
  const y=id==='rack-synth'?1.5:2.75;const w=1.6,d=1.15;
  if(id==='rack-synth') root.add(mesh(T,box(T,w+.15,y,d+.1),M.tolex,0,y/2,0,'BODY_rack'));
  else {frame(T,M,root,w-.1,y,d);root.add(mesh(T,box(T,w,.08,d),M.panelBlack,0,y-.04,0,'RIG_shelf'));}
  root.add(mesh(T,box(T,w,.18,d),M.plasticBody,0,y+.09,0,'BODY_synth_module'));
  root.add(mesh(T,box(T,.35,.02,.18),M.screen,.47,y+.19,-.25));
  for(let i=0;i<12;i++) root.add(mesh(T,cylinder(T,.035,.045),M.knobCap,-.65+(i%6)*.2,y+.2,-.33+Math.floor(i/6)*.22,'CTRL_knob'));
  for(let i=0;i<8;i++) root.add(mesh(T,box(T,.10,.025,.12),M.keyWhite,-.62+i*.17,y+.2,.35,'CTRL_button'));
}

export function catalogEquipment(T,s,f) {
  const id=s.iconId; const root=new T.Group();root.name=id; const M=MATS(T);
  if(id==='sousaphone') sousaphone(T,M,root);
  else if(id==='horn-pair') { for(const x of [-.55,.55]) { const horn=trumpetModel(T,s,1);horn.position.x=x;root.add(horn); } }
  else if(/^(synth-module|rack-synth)$/.test(id)) synthModule(T,M,root,id);
  else if(/^(guitar-case|violin-bow|bass-bow)$/.test(id)) stringAccessory(T,M,root,id);
  else if(id==='leslie-cabinet') rotaryCabinet(T,M,root);
  else if(/^(gong|tam-tam)$/.test(id)) gong(T,M,root,id==='tam-tam');
  else if(/^(guitar-stand-|guitar-rack)/.test(id)) guitarRack(T,M,root,id);
  else if(/^(speaker-on-stand|nearfield-monitor|sub-box)$/.test(id)) speaker(T,M,root,id);
  else if(/^(bar-chimes|mark-tree|tubular-bells)$/.test(id)) chimes(T,M,root,id);
  else if(/^(handpan|steel-pan)$/.test(id)) handpan(T,M,root,id);
  else if(/^(frame-drum|bodhran)$/.test(id)) frameDrum(T,M,root,id);
  else if(/^(sample-pad|octapad|practice-pad|microphone-pad)$/.test(id)) controlPad(T,M,root,id);
  else if(/^(keyboard-triple-stack|keytar)$/.test(id)) keyboardVariant(T,M,root,id);
  else return null;
  return finishAsset(T,root,f,{footprint:{w:s.w,d:s.d,h:s.h}});
}
