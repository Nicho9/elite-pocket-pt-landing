import {newDocument,type Assessment,type Document,type DraftAck} from './database';

export type DraftState={assessment:Assessment|null;document:Document|null;revision:number;acknowledgedAt:string|null;dirty:boolean;status:'loading'|'saved'|'pending'|'saving'|'offline'|'error'|'conflict';error:string;server:Assessment|null};
type Pending={command:string;expected:number;document:Document;edit:number};
export type DraftTransport={load:()=>Promise<Assessment>;save:(request:Omit<Pending,'edit'>)=>Promise<DraftAck>;online:()=>boolean;command:()=>string};
/** Memory only. One in-flight save; immutable retry envelope; no local health storage. */
export class DraftController {
  state:DraftState={assessment:null,document:null,revision:0,acknowledgedAt:null,dirty:false,status:'loading',error:'',server:null};
  private listeners=new Set<()=>void>();private edit=0;private epoch=0;private stopped=false;
  private pending:Pending|null=null;private running:Promise<void>|null=null;private timer:ReturnType<typeof setTimeout>|undefined;
  constructor(private transport:DraftTransport,private debounce=700){}
  subscribe=(fn:()=>void)=>{this.listeners.add(fn);return()=>{this.listeners.delete(fn);};};
  snapshot=()=>this.state;
  private publish(patch:Partial<DraftState>){if(this.stopped)return;this.state={...this.state,...patch};this.listeners.forEach(fn=>fn());}
  async load(){const epoch=this.epoch,edit=this.edit;try{const a=await this.transport.load();if(this.stopped||epoch!==this.epoch)return;
    if(edit!==this.edit||this.state.dirty){this.publish({server:a});return;}this.adopt(a);
  }catch{this.publish({status:'error',error:'The saved assessment could not be loaded. Retry without leaving this page.'});}}
  private adopt(a:Assessment){const r=a.revisions.find(r=>r.revision===a.head_revision);this.pending=null;
    this.publish({assessment:a,document:structuredClone(r?.document??newDocument(a.client?.profile??{},a.assessed_on)),revision:a.head_revision,acknowledgedAt:r?.saved_at??null,dirty:false,status:'saved',error:'',server:null});}
  update(fn:(d:Document)=>Document){if(!this.state.document||this.stopped)return;this.edit++;this.publish({document:fn(structuredClone(this.state.document)),dirty:true,status:this.state.status==='conflict'?'conflict':'pending',error:''});
    clearTimeout(this.timer);if(this.state.status!=='conflict')this.timer=setTimeout(()=>void this.flush(),this.debounce);}
  flush():Promise<void>{clearTimeout(this.timer);if(this.running)return this.running.then(()=>this.state.dirty&&this.state.status==='pending'?this.flush():undefined);
    if(this.stopped||!this.state.document||!this.state.dirty||this.state.status==='conflict')return Promise.resolve();
    if(!this.transport.online()){this.publish({status:'offline',error:'Offline. Edits are held in this page until a server save succeeds.'});return Promise.resolve();}
    if(!this.pending)this.pending={command:this.transport.command(),expected:this.state.revision,document:structuredClone(this.state.document),edit:this.edit};
    const pending=this.pending,epoch=this.epoch;this.publish({status:'saving',error:''});
    this.running=(async()=>{try{const ack=await this.transport.save({command:pending.command,expected:pending.expected,document:pending.document});
      if(this.stopped||epoch!==this.epoch)return;if(ack.revision!==pending.expected+1)throw new Error('Unexpected save acknowledgement');
      this.pending=null;const dirty=this.edit!==pending.edit;this.publish({revision:ack.revision,acknowledgedAt:ack.acknowledgedAt,dirty,status:dirty?'pending':'saved'});
    }catch(e){if(this.stopped||epoch!==this.epoch)return;
      const error=e as {code?:string;message?:string;status?:number};const conflict=error.code==='CONSULTATION_REVISION_CONFLICT';
      if(error.status===400)this.pending=null; // Rejected transaction: corrected input needs a fresh command.
      this.publish({status:conflict?'conflict':this.transport.online()?'error':'offline',error:error.message??'Save not acknowledged. Retry the same request.'});
      if(conflict){this.pending=null;try{const server=await this.transport.load();if(!this.stopped&&epoch===this.epoch)this.publish({server});}catch{}}
    }finally{this.running=null;if(!this.stopped && this.state.status==='pending'){clearTimeout(this.timer);this.timer=setTimeout(()=>void this.flush(),0);}}})();
    return this.running;
  }
  /** Explicit reconciliation: keep local edits on the inspected server base, or adopt server. */
  resolve(keepLocal:boolean){if(!this.state.server)return;const a=this.state.server;this.pending=null;this.epoch++;
    if(!keepLocal)this.adopt(a);else{this.publish({assessment:a,revision:a.head_revision,dirty:true,status:'pending',server:null,error:''});void this.flush();}}
  async refresh(){await this.flush();if(this.state.dirty)throw new Error('Save and resolve this draft before continuing.');await this.load();}
  dispose(){this.stopped=true;this.epoch++;clearTimeout(this.timer);this.pending=null;this.state={...this.state,document:null,assessment:null,server:null};this.listeners.forEach(fn=>fn());this.listeners.clear();}
}
