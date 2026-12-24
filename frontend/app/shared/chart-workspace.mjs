import {initialIndicators,PANE_KINDS} from './chart-indicators.mjs';
export const STUDY_NAMES={EMA:'Moving Average Exponential',SMA:'Moving Average Simple',Bollinger:'Bollinger Bands',RSI:'Relative Strength Index',MACD:'MACD',MFI:'Money Flow Index'};
export function workspaceIndicators(){
 const seen=new Set();return initialIndicators().filter(c=>{
  if(seen.has(c.kind))return false;seen.add(c.kind);return true;
 }).map(c=>({...c,id:c.kind,settings:{...c.settings,...(['EMA','SMA'].includes(c.kind)?{period:20}:{})},width:1,color:c.kind==='Bollinger'?'#6d8daa':c.kind==='EMA'?'#c0a063':c.color}));
}
export function paneHeights(total,count){const height=Math.max(60,total-26);const secondary=count?Math.min(80,height*.35/count):0;return [Math.max(1,height-count*secondary),...Array(count).fill(secondary)];}
export const TOOL_SYMBOLS={trend:'╱',horizontal:'─',vertical:'│',ray:'↗',extended:'⤢',fib:'F',rectangle:'▭',range:'↕',text:'T',channel:'∥',brush:'∿',measure:'⌁'};
