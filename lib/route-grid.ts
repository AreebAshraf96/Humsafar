import {distanceKm} from './locations';
import {corridorMatch,endpoints,isDrivingRoute,departureMs,type MatchRide,type RoutingPoint} from './route-matching';
const cellMetres=1000;
const xy=(p:RoutingPoint)=>[p.lng*111195*Math.cos(24.9*Math.PI/180),p.lat*111195];
const cell=(x:number,y:number)=>Math.floor(x/cellMetres)+':'+Math.floor(y/cellMetres);
function near(p:RoutingPoint,radius:number){const [x,y]=xy(p),cells:string[]=[];const n=Math.ceil(radius/cellMetres)+1;for(let a=-n;a<=n;a++)for(let b=-n;b<=n;b++)cells.push(cell(x+a*cellMetres,y+b*cellMetres));return cells}
/** A bounded kilometre grid prunes paths; exact ordered polyline tests follow it. */
export function distanceCandidates(rides:MatchRide[],pickup:RoutingPoint,dropoff:RoutingPoint,corridorMetres:number){
 const index=new Map<string,Set<string>>(),known=new Map<string,MatchRide>(),legacy:MatchRide[]=[];
 for(const ride of rides){const route=ride.route_plan;if(!isDrivingRoute(route)){legacy.push(ride);continue}known.set(ride.id,ride);const cells=new Set<string>();let visits=0,tooLarge=false;
  for(let i=1;i<route.coordinates.length;i++){const a=xy({lng:route.coordinates[i-1][0],lat:route.coordinates[i-1][1]}),b=xy({lng:route.coordinates[i][0],lat:route.coordinates[i][1]}),n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/500));if(n>10000||visits+n+1>16000){tooLarge=true;break}visits+=n+1;for(let j=0;j<=n;j++)cells.add(cell(a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n))}
  if(tooLarge||index.size>50000){legacy.push(ride);continue}
  for(const key of cells){let ids=index.get(key);if(!ids){ids=new Set();index.set(key,ids)}ids.add(ride.id)}
 }
 const start=new Set(near(pickup,corridorMetres).flatMap(key=>[...(index.get(key)||[])])),end=new Set(near(dropoff,corridorMetres).flatMap(key=>[...(index.get(key)||[])]));
 const compatible=[...start].filter(id=>end.has(id)).flatMap(id=>{const ride=known.get(id)!,projection=corridorMatch(ride.route_plan!,pickup,dropoff,corridorMetres);return projection?[{ride,cost:projection.pickupDistance+projection.dropoffDistance,along:projection.pickupOffset}]:[]});
 for(const ride of legacy){const points=endpoints(ride);if(points)compatible.push({ride,cost:Math.max(0,distanceKm(points[0],pickup)+distanceKm(dropoff,points[1])-distanceKm(points[0],points[1]))*1000,along:distanceKm(points[0],pickup)*1000})}
 return compatible.sort((a,b)=>a.cost-b.cost||a.along-b.along||departureMs(a.ride)-departureMs(b.ride)||a.ride.id.localeCompare(b.ride.id)).map(r=>r.ride);
}
