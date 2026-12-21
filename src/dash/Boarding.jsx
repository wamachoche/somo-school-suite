import ModuleCrud from './ModuleCrud.jsx';
export default function Boarding() {
  return <ModuleCrud title="Boarding" endpoint="/api/boarding" columns={[{key:'name',label:'House'},{key:'capacity',label:'Capacity'},{key:'warden',label:'Warden'}]} fields={[{name:'name',label:'House name'},{name:'capacity',label:'Capacity',type:'number'},{name:'warden',label:'Warden'}]} defaultForm={{name:'',capacity:0,warden:''}} />;
}