import {useId, useRef} from 'react';
import {ledgerTabTarget} from '../ledger-ui.js';

// Manual activation keeps keyboard browsing from resetting a form or fetching a panel.
export default function LedgerTabs({label, tabs, selected, onSelect, children}) {
  const prefix=useId();
  const current=tabs.some(([key])=>key===selected) ? selected : tabs[0][0];
  const buttons=useRef(new Map());
  const names=tabs.map(([key])=>key);
  const tabId=key=>`${prefix}-tab-${key}`;
  const panelId=key=>`${prefix}-panel-${key}`;
  return <>
    <div className="seg ledger-switcher ledger-section-tabs" role="tablist" aria-label={label}>
      {tabs.map(([key,text],index)=><button key={key} id={tabId(key)} ref={button=>{
        if(button) buttons.current.set(key,button); else buttons.current.delete(key);
      }} type="button" role="tab" aria-selected={key===current} aria-controls={panelId(key)}
        tabIndex={key===current ? 0 : -1} className={key===current?'on':''}
        onClick={()=>onSelect(key)} onKeyDown={e=>{
          const target=ledgerTabTarget(e.key,index,names.length);
          if(target===null) return;
          e.preventDefault();
          buttons.current.get(names[target])?.focus();
        }}>{text}</button>)}
    </div>
    {names.map(key=><div key={key} id={panelId(key)} role="tabpanel"
      aria-labelledby={tabId(key)} tabIndex={key===current?0:undefined} hidden={key!==current}>
      {key===current?children:null}
    </div>)}
  </>;
}
