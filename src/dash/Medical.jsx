import ModuleCrud from './ModuleCrud.jsx';
export default function Medical() {
  return <ModuleCrud title="Medical" endpoint="/api/medical" columns={[{key:'learnerId',label:'Learner'},{key:'condition',label:'Condition'},{key:'medication',label:'Medication'},{key:'recordedOn',label:'Recorded on'}]} fields={[{name:'learnerId',label:'Learner ID'},{name:'condition',label:'Condition'},{name:'medication',label:'Medication'},{name:'notes',label:'Notes'},{name:'recordedOn',label:'Recorded on',type:'date'}]} defaultForm={{learnerId:'',condition:'',medication:'',notes:'',recordedOn:''}} />;
}