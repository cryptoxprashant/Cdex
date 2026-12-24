// All calculations use real input rows only. null is warm-up/undefined, never a fabricated zero.
export const finite = Number.isFinite;
export function average(values, period, method = 'sma') {
  const out = values.map(() => null);
  let previous = null;
  for (let i = 0; i < values.length; i++) {
    if (!finite(values[i])) { previous = null; continue; }
    if (method !== 'sma' && previous !== null) {
      const alpha = method === 'ema' ? 2 / (period + 1) : 1 / period;
      previous += alpha * (values[i] - previous); out[i] = previous; continue;
    }
    const window = values.slice(Math.max(0, i - period + 1), i + 1);
    if (window.length === period && window.every(finite)) {
      out[i] = window.reduce((a, b) => a + b, 0) / period;
      previous = out[i];
    }
  }
  return out;
}
export function rsi(values, period) {
  const gains = values.map((x, i) => i ? Math.max(x - values[i - 1], 0) : null);
  const losses = values.map((x, i) => i ? Math.max(values[i - 1] - x, 0) : null);
  const up = average(gains, period, 'rma'), down = average(losses, period, 'rma');
  return up.map((x, i) => x === null ? null : !x && !down[i] ? 50 : !down[i] ? 100 : 100 - 100 / (1 + x / down[i]));
}
export function trueRange(rows) {
  return rows.map((r, i) => i ? Math.max(r.high - r.low, Math.abs(r.high - rows[i - 1].close), Math.abs(r.low - rows[i - 1].close)) : r.high - r.low);
}
const rolling = (a, n, fn) => a.map((_, i) => i < n - 1 ? null : fn(a.slice(i - n + 1, i + 1)));
const ratio = (a, b, zero = null) => b ? a / b : zero;
const source = (r, s) => s === 'hlc3' ? (r.high + r.low + r.close) / 3 : r[s] ?? r.close;
export const DEFINITIONS = {
  EMA: { period: 20, source: 'close' }, SMA: { period: 20, source: 'close' },
  WMA: { period: 20, source: 'close' }, VWMA: { period: 20, source: 'close' },
  VWAP: { anchor: 'utc-day', source: 'hlc3' },
  Bollinger: { period: 20, multiplier: 2, source: 'close' },
  Ichimoku: { conversion: 9, base: 26, span: 52, displacement: 26 },
  Supertrend: { period: 10, multiplier: 3 }, Donchian: { period: 20 },
  RSI: { period: 14, source: 'close', lower: 30, upper: 70 },
  MACD: { fast: 12, slow: 26, signal: 9, source: 'close' },
  Stochastic: { period: 14, smooth: 1, signal: 3, lower: 20, upper: 80 },
  'Stochastic RSI': { period: 14, stochastic: 14, smooth: 3, signal: 3, lower: 20, upper: 80 },
  ADX: { period: 14 }, ATR: { period: 14 }, CCI: { period: 20 }, ROC: { period: 12 },
  OBV: {}, MFI: { period: 14, lower: 20, upper: 80 }, 'Williams %R': { period: 14, lower: -80, upper: -20 }, Volume: {}
};
export const PANE_KINDS = new Set(['RSI','MACD','Stochastic','Stochastic RSI','ADX','ATR','CCI','ROC','OBV','MFI','Williams %R','Volume']);
export function validateSettings(kind, settings) {
  if (!DEFINITIONS[kind]) return false;
  for (const [key, value] of Object.entries(settings)) {
    if (!(key in DEFINITIONS[kind])) return false;
    if (key === 'source') { if (!['open','high','low','close','hlc3'].includes(value)) return false; }
    else if (key === 'anchor') { if (!['utc-day','loaded-window'].includes(value)) return false; }
    else if (['multiplier'].includes(key)) { if (!finite(value) || value <= 0 || value > 10) return false; }
    else if (['lower','upper'].includes(key)) { if (!finite(value) || value < -100 || value > 100) return false; }
    else if (!Number.isInteger(value) || value < 1 || value > 500) return false;
  }
  const s = { ...DEFINITIONS[kind], ...settings };
  return !(kind === 'MACD' && s.fast >= s.slow) && !(s.lower !== undefined && s.lower >= s.upper);
}
export function study(rows, kind, settings = {}, volumeUnit = 'usd') {
  if (!validateSettings(kind, settings)) throw new Error('Invalid indicator settings');
  const s = { ...DEFINITIONS[kind], ...settings }, n = s.period;
  const c = rows.map(r => source(r, s.source)), close = rows.map(r => r.close), h = rows.map(r => r.high), l = rows.map(r => r.low), v = rows.map(r => r.volume);
  const line = (values, title = kind, extra = {}) => ({ values, title, ...extra });
  if (['EMA','SMA'].includes(kind)) return [line(average(c, n, kind.toLowerCase()))];
  if (kind === 'WMA') return [line(rolling(c, n, a => a.reduce((sum,x,i) => sum+x*(i+1),0)/(n*(n+1)/2)))];
  // Provider volume is USD turnover. Do not silently use it as base-token quantity.
  if (['VWAP','VWMA','MFI'].includes(kind) && volumeUnit !== 'base') return [{...line(rows.map(() => null)), unavailable: 'Requires base-token volume; current provider supplies USD turnover.'}];
  if (kind === 'VWMA') return [line(rows.map((_, i) => i < n-1 ? null : ratio(c.slice(i-n+1,i+1).reduce((a,x,j) => a+x*v[i-n+1+j],0),v.slice(i-n+1,i+1).reduce((a,b)=>a+b,0))))];
  if (kind === 'VWAP') {
    let total = 0, weighted = 0, day = null;
    return [line(rows.map((r,i) => { const key=Math.floor(r.time/86400); if (s.anchor==='utc-day' && key!==day) {day=key;total=0;weighted=0;} total+=v[i]; weighted+=c[i]*v[i];return ratio(weighted,total); }))];
  }
  if (kind === 'Bollinger') {
    const mid=average(c,n), sd=rolling(c,n,a=>{const m=a.reduce((x,y)=>x+y,0)/n;return Math.sqrt(a.reduce((z,x)=>z+(x-m)**2,0)/n)});
    return [line(mid,'Basis'),line(mid.map((x,i)=>x===null?null:x+s.multiplier*sd[i]),'Upper'),line(mid.map((x,i)=>x===null?null:x-s.multiplier*sd[i]),'Lower')];
  }
  if (kind === 'RSI') return [line(rsi(c,n))];
  if (kind === 'MACD') {
    const fast=average(c,s.fast,'ema'),slow=average(c,s.slow,'ema'),m=fast.map((x,i)=>x===null||slow[i]===null?null:x-slow[i]),sig=average(m,s.signal,'ema');
    return [line(m,'MACD'),line(sig,'Signal'),line(m.map((x,i)=>x===null||sig[i]===null?null:x-sig[i]),'Histogram',{histogram:true})];
  }
  if (kind === 'ATR') return [line(average(trueRange(rows),n,'rma'))];
  if (kind === 'ADX') {
    const tr=trueRange(rows).map((x,i)=>i?x:null),plus=rows.map((r,i)=>{if(!i)return null;const up=r.high-h[i-1],down=l[i-1]-r.low;return up>down&&up>0?up:0}),minus=rows.map((r,i)=>{if(!i)return null;const up=r.high-h[i-1],down=l[i-1]-r.low;return down>up&&down>0?down:0});
    const a=average(tr,n,'rma'),p=average(plus,n,'rma'),m=average(minus,n,'rma');
    const dx=a.map((x,i)=>x===null?null:x===0?0:100*(Math.abs(p[i]-m[i])/(p[i]+m[i]||1)));
    return [line(average(dx,n,'rma'))];
  }
  if (kind==='Stochastic'||kind==='Stochastic RSI') {
    const values=kind==='Stochastic RSI'?rsi(close,n):close, len=s.stochastic||n;
    const raw=values.map((x,i)=>{if(i<len-1||!finite(x))return null;const hi=kind==='Stochastic RSI'?values.slice(i-len+1,i+1):h.slice(i-len+1,i+1),lo=kind==='Stochastic RSI'?hi:l.slice(i-len+1,i+1);if(!hi.every(finite)||!lo.every(finite))return null;const top=Math.max(...hi),bottom=Math.min(...lo);return top===bottom?50:100*(x-bottom)/(top-bottom)});
    const k=average(raw,s.smooth);return [line(k,'%K'),line(average(k,s.signal),'%D')];
  }
  if (kind==='CCI') {const tp=rows.map(r=>(r.high+r.low+r.close)/3);return [line(rolling(tp,n,a=>{const m=a.reduce((x,y)=>x+y,0)/n,d=a.reduce((z,x)=>z+Math.abs(x-m),0)/n;return d?(a.at(-1)-m)/(.015*d):0}))];}
  if (kind==='ROC') return [line(close.map((x,i)=>i<n?null:100*(x/close[i-n]-1)))];
  if (kind==='OBV') {let total=0;return [line(rows.map((r,i)=>{if(i)total+=Math.sign(r.close-close[i-1])*r.volume;return total;}),volumeUnit==='usd'?'OBV (USD turnover)':'OBV')];}
  if (kind==='MFI') {const tp=rows.map(r=>(r.high+r.low+r.close)/3);return [line(tp.map((_,i)=>{if(i<n)return null;let pos=0,neg=0;for(let j=i-n+1;j<=i;j++){if(tp[j]>tp[j-1])pos+=tp[j]*v[j];if(tp[j]<tp[j-1])neg+=tp[j]*v[j];}return !pos&&!neg?50:!neg?100:100-100/(1+pos/neg)}))];}
  if (kind==='Williams %R') return [line(rows.map((r,i)=>{if(i<n-1)return null;const hi=Math.max(...h.slice(i-n+1,i+1)),lo=Math.min(...l.slice(i-n+1,i+1));return hi===lo?-50:-100*(hi-r.close)/(hi-lo)}))];
  if (kind==='Donchian') {const hi=rolling(h,n,a=>Math.max(...a)),lo=rolling(l,n,a=>Math.min(...a));return [line(hi,'Upper'),line(hi.map((x,i)=>x===null?null:(x+lo[i])/2),'Middle'),line(lo,'Lower')];}
  if (kind==='Supertrend') {
    const atr=average(trueRange(rows),n,'rma');let upper=null,lower=null,direction=1,previous=null;
    return [line(rows.map((r,i)=>{if(atr[i]===null)return null;const bu=(r.high+r.low)/2+s.multiplier*atr[i],bl=(r.high+r.low)/2-s.multiplier*atr[i];
      const u=upper===null||bu<upper||close[i-1]>upper?bu:upper,d=lower===null||bl>lower||close[i-1]<lower?bl:lower;
      if(previous===null)direction=1;else if(previous===upper)direction=r.close>u?1:-1;else direction=r.close<d?-1:1;
      upper=u;lower=d;previous=direction===1?lower:upper;return previous;}))];
  }
  if (kind==='Ichimoku') {
    const mid=len=>h.map((_,i)=>i<len-1?null:(Math.max(...h.slice(i-len+1,i+1))+Math.min(...l.slice(i-len+1,i+1)))/2);
    const tenkan=mid(s.conversion),kijun=mid(s.base),b=mid(s.span),a=tenkan.map((x,i)=>x===null||kijun[i]===null?null:(x+kijun[i])/2);
    return [line(tenkan,'Tenkan'),line(kijun,'Kijun'),line(a,'Senkou A',{offset:s.displacement}),line(b,'Senkou B',{offset:s.displacement}),line(close,'Chikou',{offset:-s.displacement})];
  }
  if (kind==='Volume') return [line(v,'Volume (USD)',{histogram:true})];
  return [];
}
export function initialIndicators() {
  const make=(kind,period,id)=>({id,kind,enabled:kind==='Volume',settings:{...DEFINITIONS[kind],...(period?{period}: {})},color:kind==='EMA'?'#f6c85f':'#42a5f5',width:2});
  return [...[9,20,50,100,200].map(n=>make('EMA',n,`ema-${n}`)),...[20,50,200].map(n=>make('SMA',n,`sma-${n}`)),...Object.keys(DEFINITIONS).filter(k=>!['EMA','SMA'].includes(k)).map(k=>make(k,null,k))];
}
// Keep whitespace for warm-up so all panes share exactly the main time coordinates.
export function indicatorPoints(rows, output, interval, timeframe) {
  return output.values.flatMap((value,i)=>{
    const index=i+(output.offset||0);
    if(index<0)return [];
    const last=rows.at(-1);
    const time=rows[index]?.time??(timeframe==='1M'?Date.UTC(new Date(last.time*1000).getUTCFullYear(),new Date(last.time*1000).getUTCMonth()+index-rows.length+1,1)/1000:last?.time+(index-rows.length+1)*interval);
    return [{time,...(finite(value)?{value}: {})}];
  });
}

export function minimumHistory(kind, settings = {}) {
  const s = { ...DEFINITIONS[kind], ...settings }, n = s.period || 1;
  if (kind === 'RSI' || kind === 'MFI' || kind === 'ROC') return n + 1;
  if (kind === 'MACD') return s.slow + s.signal - 1;
  if (kind === 'ADX') return 2 * n;
  if (kind === 'Stochastic') return n + s.smooth + s.signal - 2;
  if (kind === 'Stochastic RSI') return n + s.stochastic + s.smooth + s.signal - 2;
  if (kind === 'Ichimoku') return Math.max(s.conversion, s.base, s.span);
  return n;
}
export function studyAvailability(rows, kind, settings, outputs, index = rows.length - 1) {
  const unavailable = outputs.find(o => o.unavailable)?.unavailable;
  if (unavailable) return unavailable;
  const required = minimumHistory(kind, settings);
  if (rows.length < required) return `Insufficient history: requires ${required} candles; ${rows.length} available.`;
  if (index < 0) return 'No candle at cursor.';
  if (!outputs.some(o => Number.isFinite(o.values[index]))) return `Warming up at cursor: requires ${required} candles; ${index + 1} observations through cursor (${rows.length} available).`;
  return '';
}
