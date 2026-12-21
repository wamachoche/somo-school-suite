import ModuleCrud from './ModuleCrud.jsx';
export default function Meals() {
  return <ModuleCrud title="Meals" endpoint="/api/meals" columns={[{key:'name',label:'Meal'},{key:'mealType',label:'Type'},{key:'servedOn',label:'Served on'},{key:'notes',label:'Notes'}]} fields={[{name:'name',label:'Meal name'},{name:'mealType',label:'Type',type:'select',options:['breakfast','lunch','supper']},{name:'servedOn',label:'Served on',type:'date'},{name:'notes',label:'Notes'}]} defaultForm={{name:'',mealType:'lunch',servedOn:'',notes:''}} />;
}