import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Check,ChevronDown,Cpu,Search} from 'lucide-react';
import {ProviderMark} from './ProviderMark';
import type {ConfiguredModel} from '../../utils/configuredModels';
interface Props {label:string;options:ConfiguredModel[];selected:string[];onSelect:(id:string)=>void;multiple?:boolean;disabled?:boolean;provider?:string;placeholder?:string;}
/** Portaled to avoid clipping inside Settings and the session composer. */
export function ModelChoiceDropdown({label,options,selected,onSelect,multiple=false,disabled=false,provider,placeholder='Choose model'}:Props){
 const [open,setOpen]=useState(false),[search,setSearch]=useState('');
 const [position, setPosition] = useState<{ left: number; top?: number; bottom?: number; width: number; height: number }>({ left: 0, top: 0, width: 320, height: 360 });
 const anchor=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null),id=useId();
 useLayoutEffect(() => {
    if (!open) return;
    function place() {
        const bounds = anchor.current?.getBoundingClientRect();
        if (!bounds) return;
        const width = Math.min(360, innerWidth - 24);
        const below = innerHeight - bounds.bottom - 18;
        const above = bounds.top - 18;
        const down = below >= Math.min(300, above);
        setPosition({
            left: Math.max(12, Math.min(bounds.right - width, innerWidth - width - 12)),
            ...(down ? { top: bounds.bottom + 6 } : { bottom: innerHeight - bounds.top + 6 }),
            width, height: Math.max(0, Math.min(360, down ? below : above)),
        });
    }
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
        window.removeEventListener('resize', place);
        window.removeEventListener('scroll', place, true);
    };
 }, [open]);
 useEffect(()=>{if(!open)return;const outside=(e:MouseEvent)=>{if(!anchor.current?.contains(e.target as Node)&&!menu.current?.contains(e.target as Node))setOpen(false);};const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();setOpen(false);anchor.current?.focus();}};document.addEventListener('mousedown',outside);document.addEventListener('keydown',key,true);return()=>{document.removeEventListener('mousedown',outside);document.removeEventListener('keydown',key,true);};},[open]);
 const picked=selected.map(id=>options.find(m=>m.id===id)).filter(Boolean) as ConfiguredModel[];
 const shown=options.filter(m=>`${m.label} ${m.provider}`.toLowerCase().includes(search.toLowerCase()));
 return <><button ref={anchor} type="button" role="combobox" aria-label={label} aria-controls={id} aria-expanded={open} aria-haspopup="listbox" disabled={disabled} onClick={()=>{setSearch('');setOpen(!open);}} className="flex items-center justify-between gap-3 min-w-0 w-full rounded-xl border border-border-muted bg-bg-elevated px-4 py-3 text-text-primary hover:bg-bg-input disabled:opacity-50">
 <span className="flex items-center gap-2 min-w-0">{(provider||picked[0])&&<ProviderMark provider={provider||picked[0].provider} size={18} fallback={<Cpu size={18}/>}/>}<span className="truncate">{multiple?(picked.length?`${picked.length} of 3 selected`:placeholder):(picked[0]?.label||placeholder)}</span></span><ChevronDown size={16} className="shrink-0"/>
 </button>{open&&createPortal(<div ref={menu} className={(anchor.current?.closest('.sp-desktop') ? 'sp-model-popup ' : '') + "fixed z-[100000] rounded-2xl border border-border-muted bg-bg-elevated text-text-primary shadow-2xl flex flex-col overflow-hidden"} style={{left:position.left,top:position.top,bottom:position.bottom,width:position.width,maxHeight:position.height}}>
 <label className="flex items-center gap-2 p-3 border-b border-border-muted"><Search size={16} className="text-text-secondary"/><input autoFocus aria-label={`Search ${label}`} placeholder="Search models" className="min-w-0 flex-1 bg-transparent text-sm outline-none" value={search} onChange={e=>setSearch(e.target.value)}/></label>
 <div id={id} role="listbox" aria-label={label} aria-multiselectable={multiple||undefined} className="overflow-y-auto p-2 min-h-0">{shown.map(m=><button key={`${m.provider}:${m.id}`} role="option" aria-label={m.label} aria-selected={selected.includes(m.id)} disabled={disabled} type="button" onClick={()=>{onSelect(m.id);if(!multiple){setOpen(false);anchor.current?.focus();}}} className="w-full flex items-center gap-3 text-left rounded-xl px-3 py-3 hover:bg-bg-input disabled:opacity-50"><ProviderMark provider={m.provider} size={19} fallback={<Cpu size={19}/>}/><span className="flex-1 min-w-0 break-words text-sm">{m.label}</span>{selected.includes(m.id)&&<Check size={17} className="text-accent-primary shrink-0"/>}</button>)}{!shown.length&&<p className="p-4 text-sm text-text-secondary">No matching chat models. Refresh this provider’s models in AI Providers.</p>}</div>
 </div>,document.body)}</>;
}
