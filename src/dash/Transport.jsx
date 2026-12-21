import ModuleCrud from './ModuleCrud.jsx';
export default function Transport() {
  return <ModuleCrud title="Transport" endpoint="/api/transport" columns={[{key:'name',label:'Route'},{key:'vehicle',label:'Vehicle'},{key:'driver',label:'Driver'},{key:'capacity',label:'Capacity'}]} fields={[{name:'name',label:'Route name'},{name:'vehicle',label:'Vehicle'},{name:'driver',label:'Driver'},{name:'capacity',label:'Capacity',type:'number'}]} defaultForm={{name:'',vehicle:'',driver:'',capacity:0}} />;
}