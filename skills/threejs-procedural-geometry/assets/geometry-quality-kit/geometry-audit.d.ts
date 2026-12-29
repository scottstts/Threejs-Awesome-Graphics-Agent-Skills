import type {Mesh,Object3D} from "three";
import type {XYZ} from "./procedural-mesh.js";
export interface Skipped { meshes:number; instances:number }
export interface Selection { includeInstanced?:boolean; skip?:(object:Mesh,name:string)=>boolean }
export interface AuditOptions extends Selection {
  top?:number; maxTriangles?:number; minArea?:number; overlapArea?:number; angleRadians?:number;
  planeDistance?:number; planeCellNormal?:number; planeCellDistance?:number; normalLengthTolerance?:number;
  clash?:boolean; clashAllow?:[string,string][]; clashDepth?:number; minimumClashCrossings?:number;
  clashCellSize?:number; maxCellsPerTriangle?:number; selfIntersections?:boolean; strictContact?:boolean;
  contactEpsilon?:number; bounds?:null|{radius:number;centerX?:number;centerZ?:number;minY:number;maxY:number};
}
export const GEOMETRY_AUDIT_DEFAULTS:Readonly<AuditOptions & {unit:string}>;
interface Overlap {a:string;b:string;areaCm2:number;pairs:number}
export interface AuditReport {
  status:"pass"|"fail"|"incomplete"; ms:number; meshes:number; triangles:number; compared:number; truncated:boolean;
  counts:Record<"zfight"|"clash"|"defects"|"noMaterial"|"selfIntersections",number>;
  coverage:{skipped:Record<"meshes"|"instances"|"area"|"bounds",number>;clash:boolean;bounded:boolean;selfIntersections:boolean;cappedCrossings:number;displayLimited:boolean};
  zfight:(Overlap & {at:XYZ})[]; zfightTotalCm2:number; backToBack:number; opposed:Overlap[]; opposedCount:number;
  defects:{name:string;triangles:number;degenerate:number;nonFinite:number;badNormals:number;incompleteCorners:number}[];
  noMaterial:string[]; clash:{a:string;b:string;crossings:number;capped:boolean}[];
  selfIntersections:{mesh:string;triangles:[number,number]}[];
}
export function auditGeometry(root:Object3D,opts?:AuditOptions):AuditReport;
export function logAuditReport(report:AuditReport):AuditReport;
export function auditSupport(root:Object3D,opts?:Selection & {contactTol?:number;groundTol?:number;groundHeight?:(x:number,z:number)=>number}):{
  hits:{mesh:string;group:string;at:XYZ;size:XYZ;lowestY:number}[];summary:{skipped:Skipped;sampled:true;components:number;unsupported:number}
};
export function auditFaceting(root:Object3D,opts?:Selection & {maxDeg?:number;minDeg?:number;minEdges?:number}):{
  hits:{mesh:string;facetEdges:number|null;hint?:string;at?:XYZ;facetEdgeLength?:number;sharedVertices?:boolean}[];summary:{skipped:Skipped;meshesChecked:number;meshesWithFacets:number}
};
export function auditGroupClearance(root:Object3D,opts?:Selection & {seat?:number;between?:[string,string];sampleStep?:number;maxPointsPerComp?:number}):{
  hits:{meshes:[string,string];groups:[string,string];depth:number;insidePoints:number;at:XYZ}[];
  summary:{skipped:Skipped;sampled:true;capped:number;open:number;pairs:number;worstDepth:number}
};
export interface Bearing {mesh:string;partId?:number;partName?:string;at:XYZ;area:number;contact:number;penetration:number;nearestGap:number|null;supports:string[];ok:boolean}
type SurfaceTest=(name:string,face:[XYZ,XYZ,XYZ])=>boolean;
export function auditBearings(root:Object3D,opts:Selection & {feet:SurfaceTest;supports:SurfaceTest;tolerance?:number;minimumFraction?:number;flatness?:number}):{
  status:"pass"|"fail"|"incomplete";skipped:Skipped;bearings:Bearing[];hits:Bearing[]
};
