interface Options {label?:string;severity?:"error"|"warning"}
interface Check<C,V> extends Options {id:string;measure(c:C):V;accept(value:V,c:C):boolean;expected:string}
interface Result extends Options {id:string;expected:string;value?:unknown;error?:string;ok:boolean}
interface Report {name:string;ok:boolean;failures:Result[];warnings:Result[];results:Result[]}
export function runGeometryContract<C>(contract:{name?:string;checks:Check<C,unknown>[]},context:C):Report;
export function assertGeometryContract(report:Report):Report;
export function predicateCheck<C,V>(id:string,measure:(c:C)=>V,accept:(value:V,c:C)=>boolean,expected:string,options?:Options):Check<C,V>;
export function rangeCheck<C>(id:string,measure:(c:C)=>number,min:number,max:number,options?:Options):Check<C,number>;
export const nearCheck:typeof rangeCheck;
export function minimumCheck<C>(id:string,measure:(c:C)=>number,min:number,options?:Options):Check<C,number>;
export const maximumCheck:typeof minimumCheck;
export function intervalOverlap(a0:number,a1:number,b0:number,b1:number):number;
type Point={x:number;y:number;z:number};
type Bounds={min:Point;max:Point};
export function boundsContains(a:Bounds,b:Bounds,tolerance?:number):boolean;
export function boundsIntersectionDepth(a:Bounds,b:Bounds):[number,number,number];
export function boundsGapAlongAxis(a:Bounds,b:Bounds,axis:keyof Point):number;
