import type {MeshData,Soup} from "./procedural-mesh.js";
interface Check {ok:boolean;issues:{code:string;message:string;[key:string]:unknown}[]}
export const DEFAULT_TOPOLOGY_OPTIONS:Readonly<{closed:boolean;maxComponents:number;duplicateDistance:number;degenerateArea:number;checkOrientation:boolean}>;
export function auditMeshData(mesh:MeshData,options?:Partial<typeof DEFAULT_TOPOLOGY_OPTIONS>):Check & {counts:Record<string,number>;signedVolume:number;componentVolumes:number[]};
export function auditTriangleSoup(soup:Pick<Soup,"positions"|"normals">,options?:{unitNormalTolerance?:number;degenerateArea?:number}):Check & {triangles:number};
export function assertMeshAudit<T extends Check>(report:T,label?:string):T;
