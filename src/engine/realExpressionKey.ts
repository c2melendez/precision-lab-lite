/** Bounded structural expression key shared by real limits and primitive dispatch. */
export function realLimitKey(source:string):string|null {
  if(source.length>400)return null;
  const tokens=source.match(/[A-Za-z][A-Za-z0-9]*|\d+(?:\.\d+)?|[()+\-*/^]/g);
  if(!tokens||tokens.join("")!==source.replace(/\s/g,"")||tokens.length>160)return null;
  let i=0;
  function parse(min:number,depth:number):string {
    if(depth>40)throw Error("depth");
    const t=tokens![i++];let left:string;
    if(t==="("){left=parse(0,depth+1);if(tokens![i++]!==")")throw Error("group");}
    else if(t==="-"||t==="+"){const value=parse(3,depth+1);left=t==="-"?"neg("+value+")":value;}
    else if(t&&/^[A-Za-z]/.test(t)&&tokens![i]==="("){
      i++;const arg=parse(0,depth+1);if(tokens![i++]!==")")throw Error("call");
      left=t==="exp"?"^(e,"+arg+")":(t==="log"?"ln":t)+"("+arg+")";
    }else if(t&&/^(?:[A-Za-z][A-Za-z0-9]*|\d+(?:\.\d+)?)$/.test(t))left=t;
    else throw Error("atom");
    const prec:Record<string,number>={"+":1,"-":1,"*":2,"/":2,"^":4};
    while(i<tokens!.length){
      const op=tokens![i],p=prec[op];if(p===undefined||p<min)break;
      i++;const right=parse(op==="^"?p:p+1,depth+1);left=op+"("+left+","+right+")";
    }
    return left;
  }
  try{const key=parse(0,0);return i===tokens.length?key:null;}catch{return null;}
}
