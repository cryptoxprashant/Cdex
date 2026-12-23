"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import Shell from "../../shared/Shell";
import { DEMO_FEATURED_TOKENS } from "../../shared/demoFeaturedTokens";

const money = value => "$" + Number(value).toLocaleString("en-US", { maximumFractionDigits: value < 1 ? 5 : 2 });
const timeframes = ["1m", "5m", "15m", "1h", "4h", "1d", "1w"];

export default function DemoTokenPage() {
  const params = useParams();
  const token = DEMO_FEATURED_TOKENS.find(item => item.slug === params.slug) || DEMO_FEATURED_TOKENS[0];
  const [timeframe, setTimeframe] = useState("1h");
  const [showEMA, setShowEMA] = useState(true);
  const [showRSI, setShowRSI] = useState(false);
  const points = useMemo(() => Array.from({ length: 48 }, (_, i) => {
    const wave = Math.sin((i + token.slug.length) * 0.57) * 8 + Math.cos(i * 0.21) * 5;
    return 52 + wave + i * 0.12 + (token.symbol.length % 3);
  }), [token.slug, token.symbol]);
  const chartPoints = points.map((value, i) => `${i * 10},${100 - value}`).join(" ");
  const emaPoints = points.map((value, i) => `${i * 10},${100 - (value * 0.82 + 9)}`).join(" ");
  const transactions = Array.from({ length: 10 }, (_, i) => ({
    side: i % 3 === 0 ? "SELL" : "BUY",
    price: Number(token.price) * (1 + (i - 4) * 0.003),
    amount: 120 + i * 37,
    age: (i + 1) * 2
  }));
  return <Shell active="pairs" chatChain={token.chain}>
    <style jsx global>{`
      .demo-token-page{padding:18px 20px 30px;color:#eaf0f7;max-width:1500px;margin:auto}
      .demo-banner{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 13px;border:1px solid #8b6a2b;background:#171b22;border-radius:6px;color:#f3d18a;font-size:11px;margin-bottom:13px}
      .demo-heading{display:flex;align-items:center;gap:12px;margin-bottom:14px}.demo-logo{width:48px;height:48px;border-radius:50%;display:grid;place-items:center;background:linear-gradient(135deg,#294c72,#725a9c);font-weight:900;font-size:15px;border:1px solid #6684aa}
      .demo-muted{color:#91a0b5;font-size:11px}.demo-grid{display:grid;grid-template-columns:minmax(0,1fr) 285px;gap:12px}
      .demo-panel{background:#0d1522;border:1px solid #263449;border-radius:6px;padding:13px;min-width:0}.demo-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:12px}
      .demo-stat{background:#111d2d;border:1px solid #24364e;padding:10px;border-radius:5px}.demo-stat small{display:block;color:#8fa0b6;font-size:9px;margin-bottom:5px}.demo-stat b{font-size:15px}
      .demo-chart-head{display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap}.demo-pills{display:flex;gap:5px;flex-wrap:wrap}
      .demo-pills button{background:#111d2d;border:1px solid #2b3b52;color:#b8c5d6;padding:5px 8px;border-radius:4px;font-size:10px;cursor:pointer}
      .demo-pills button.active{border-color:#d4b15e;color:#f4d68d}.demo-svg{width:100%;height:260px;display:block;margin-top:10px;background:repeating-linear-gradient(to bottom,transparent 0,transparent 50px,#1b293b 51px),repeating-linear-gradient(to right,transparent 0,transparent 98px,#1b293b 99px)}
      .demo-transaction{display:grid;grid-template-columns:60px 1fr 1fr 70px;gap:8px;padding:9px 0;border-bottom:1px solid #1d2a3d;font-size:10px}.demo-buy{color:#4bd6a0}.demo-sell{color:#f28d8d}
      .demo-side-row{display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid #1d2a3d;font-size:11px}.demo-side-row span{color:#8fa0b6}
      @media(max-width:900px){.demo-grid{grid-template-columns:1fr}.demo-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media(max-width:560px){.demo-token-page{padding:12px}.demo-stat b{font-size:12px}.demo-svg{height:200px}.demo-banner{align-items:flex-start;flex-direction:column}}
    `}</style>
    <main className="demo-token-page">
      <div className="demo-banner"><b>DEMO ENVIRONMENT · DEMO DATA ONLY</b><span>Fictional token and synthetic market figures. No real contract, trades, wallet activity or payments.</span></div>
      <div className="demo-heading"><div className="demo-logo">{token.symbol.slice(0,2)}</div><div><h1 style={{fontSize:22,margin:0}}>{token.name} <span className="demo-muted">({token.symbol})</span></h1><div className="demo-muted">{token.network} · Featured Token showcase</div></div></div>
      <div className="demo-stats">
        <div className="demo-stat"><small>PRICE · DEMO DATA</small><b>{money(token.price)}</b></div>
        <div className="demo-stat"><small>LIQUIDITY · DEMO DATA</small><b>{money(token.liquidity)}</b></div>
        <div className="demo-stat"><small>24H VOLUME · DEMO DATA</small><b>{money(token.volume)}</b></div>
        <div className="demo-stat"><small>24H CHANGE · DEMO DATA</small><b style={{color:token.change>=0?"#4bd6a0":"#f28d8d"}}>{token.change>=0?"+":""}{token.change.toFixed(2)}%</b></div>
      </div>
      <div className="demo-grid">
        <section>
          <div className="demo-panel">
            <div className="demo-chart-head"><div><b>Price chart</b><div className="demo-muted">Synthetic chart preview · DEMO DATA</div></div><div className="demo-pills">{timeframes.map(item=><button key={item} className={timeframe===item?"active":""} onClick={()=>setTimeframe(item)}>{item}</button>)}</div></div>
            <div className="demo-pills" style={{marginTop:10}}><button className={showEMA?"active":""} onClick={()=>setShowEMA(!showEMA)}>EMA {showEMA?"ON":"OFF"}</button><button className={showRSI?"active":""} onClick={()=>setShowRSI(!showRSI)}>RSI {showRSI?"ON":"OFF"}</button><span className="demo-muted">Indicator controls are illustrative</span></div>
            <svg className="demo-svg" viewBox="0 0 480 110" preserveAspectRatio="none" role="img" aria-label="Synthetic demo price chart">
              <polyline points={chartPoints} fill="none" stroke="#5bd6b0" strokeWidth="1.8" vectorEffect="non-scaling-stroke"/>
              {showEMA && <polyline points={emaPoints} fill="none" stroke="#e4b85d" strokeWidth="1.2" strokeDasharray="5 4" vectorEffect="non-scaling-stroke"/>}
            </svg>
            {showRSI && <div className="demo-stat" style={{marginTop:8}}><small>RSI · DEMO DATA</small><b>54.2</b></div>}
            <div className="demo-muted" style={{marginTop:8}}>Selected interval: {timeframe}. All chart values are generated for interface testing only.</div>
          </div>
          <div className="demo-panel" style={{marginTop:12}}>
            <b>Recent transactions</b><div className="demo-muted">10 synthetic rows · DEMO DATA · not blockchain transactions</div>
            <div className="demo-transaction" style={{color:"#8fa0b6"}}><b>TYPE</b><b>PRICE</b><b>AMOUNT</b><b>AGE</b></div>
            {transactions.map((tx,i)=><div className="demo-transaction" key={i}><b className={tx.side==="BUY"?"demo-buy":"demo-sell"}>{tx.side}</b><span>{money(tx.price)}</span><span>{tx.amount.toLocaleString()} {token.symbol}</span><span>{tx.age}m ago</span></div>)}
          </div>
        </section>
        <aside className="demo-panel">
          <b>Token information</b><div className="demo-muted">Illustrative details · DEMO DATA</div>
          <div className="demo-side-row"><span>Network</span><b>{token.network}</b></div>
          <div className="demo-side-row"><span>Symbol</span><b>{token.symbol}</b></div>
          <div className="demo-side-row"><span>Pair age</span><b>{token.age} days</b></div>
          <div className="demo-side-row"><span>Market cap</span><b>{money(token.liquidity*7.4)}</b></div>
          <div className="demo-side-row"><span>FDV</span><b>{money(token.liquidity*8.1)}</b></div>
          <div className="demo-side-row"><span>Contract</span><b>Not deployed</b></div>
          <div className="demo-side-row"><span>Project links</span><b>Demo only</b></div>
          <div style={{marginTop:16,padding:10,background:"#111d2d",borderRadius:5}}><b style={{fontSize:11}}>Community</b><p className="demo-muted">Demo chat preview is disabled. Paid member rooms remain private and separate from this showcase.</p></div>
          <Link href="/" style={{display:"inline-block",marginTop:16,color:"#e5c16e",fontSize:11}}>← Back to All Pairs</Link>
        </aside>
      </div>
    </main>
  </Shell>;
}
