import type {Group,Material,Object3D} from "three";
import type {MeshData,Options} from "./procedural-mesh.js";
export interface Part {name:string;slot:string;meshData:MeshData;contract?:unknown;castShadow?:boolean;receiveShadow?:boolean}
export function buildNamedAuditGroup(parts:Part[],materials:Record<string,Material>,options?:Options):Group;
export function buildMergedAssembly(parts:Part[],materials:Record<string,Material>,options?:Options & {retainParts?:boolean}):Group;
export function disposeHierarchy(root:Object3D,disposeMaterials?:boolean):void;
type Sample<P,R>={pose:P;report:R};
export function auditMotion<P,R extends {status:"pass"|"fail"|"incomplete"}>(options:{
  poses:readonly P[]; apply(pose:P):void; inspect(pose:P):R; restore():void;
}):{sampled:true;samples:Sample<P,R>[];failures:Sample<P,R>[];incomplete:Sample<P,R>[]};
