import model from './route-ranking-model.json';
import type {RouteMatch} from './route-matching';
export function rankingFeatures(match:RouteMatch):number[]{return [match.detourMetres/1000,(match.pickupAccessMetres??0)/1000,(match.dropoffAccessMetres??0)/1000,(match.pickupAlongRouteMetres??0)/1000]}
export function rankMatch(match:RouteMatch):number{
 if(!model.trained||model.features.join(',')!=='detourKm,pickupAccessKm,dropoffAccessKm,pickupAlongRouteKm')return match.score;
 const features=rankingFeatures(match);
 if(model.weights.length!==4||model.mean.length!==4||model.scale.length!==4||model.scale.some(s=>!Number.isFinite(s)||s<=0)||[...model.weights,...model.mean,model.intercept,...features].some(v=>!Number.isFinite(v)))return match.score;
 const z=model.intercept+features.reduce((sum,value,i)=>sum+(value-model.mean[i])/model.scale[i]*model.weights[i],0);
 // Learned acceptance is only a final distance-tie adjustment; hard route/time/capacity
 // constraints are enforced before this function and can never be learned away.
 return match.score-1e-14/(1+Math.exp(-Math.max(-30,Math.min(30,z))));
}
export const rankingVersion=model.trained?model.version:'distance-priority-v2 (untrained)';
