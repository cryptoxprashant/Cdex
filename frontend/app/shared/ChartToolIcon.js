// Font-independent monochrome toolbar paths. Labels/handlers live on buttons.
export const TOOL_PATHS={
 select:'M5 3v15l4-4 4 7 3-2-4-7h6Z',trend:'M4 20 20 4',horizontal:'M3 12h18',vertical:'M12 3v18',ray:'M4 20 20 4m-7 0h7v7',extended:'M3 21 21 3M3 16v5h5M16 3h5v5',
 fib:'M3 4h18M3 9h13M3 14h18M3 20h13',rectangle:'M4 5h16v14H4Z',range:'M8 4H4v16h4M16 4h4v16h-4M12 5v14m-3-3 3 3 3-3M9 8l3-3 3 3',text:'M4 5h16M12 5v15M8 20h8',channel:'M3 15 17 3M7 21 21 9',brush:'M4 18c0-7 5-13 8-12s-4 11 0 12 5-6 8-10',measure:'m4 16 12-12 4 4L8 20Zm4-4 2 2m1-5 2 2m1-5 2 2',
 undo:'M8 5 3 10l5 5M3 10h11a6 6 0 0 1 0 12',redo:'m16 5 5 5-5 5M21 10H10a6 6 0 0 0 0 12',edit:'m4 16 12-12 4 4L8 20H4Zm10-10 4 4',delete:'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 10v7m4-7v7',clear:'m5 5 14 14M19 5 5 19'
};
export default function ChartToolIcon({tool}){return <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" data-chart-tool={tool}><path d={TOOL_PATHS[tool]||TOOL_PATHS.select}/></svg>;}
