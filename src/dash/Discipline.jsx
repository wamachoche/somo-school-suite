import ModuleCrud from './ModuleCrud.jsx';
export default function Discipline() {
  return <ModuleCrud title="Discipline" endpoint="/api/discipline" columns={[{key:'learnerId',label:'Learner'},{key:'incident',label:'Incident'},{key:'actionTaken',label:'Action taken'},{key:'recordedOn',label:'Recorded on'}]} fields={[{name:'learnerId',label:'Learner ID'},{name:'incident',label:'Incident'},{name:'actionTaken',label:'Action taken'},{name:'recordedOn',label:'Recorded on',type:'date'}]} defaultForm={{learnerId:'',incident:'',actionTaken:'',recordedOn:''}} />;
}