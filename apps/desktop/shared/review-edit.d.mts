import type {Review} from '../src/types';
export function splitLine(review:Review,index:number,offset:number,splitUs:number,newId:string):Review;
export function mergeLine(review:Review,index:number):Review;
export function deleteLine(review:Review,index:number):Review;
