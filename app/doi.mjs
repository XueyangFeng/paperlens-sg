// Join only at plausible DOI boundaries. Never consume a new numbered reference.
export function doiContinuation(line,next){
 if(!next||/^(?:\[\d+\]|\(\d+\)|\d+[.)、]\s)/i.test(next))return "";
 const token=next.match(/^[-._;()/:a-z0-9]+/i)?.[0];
 if(!token)return "";
 if(/(?:doi\s*[:：]|doi\.org\/)$/i.test(line))return /^10\.\d{4,9}\//.test(token)?token:"";
 if(/\b10\.\d{4,9}$/.test(line))return /^\/[a-z0-9]/i.test(token)?token:"";
 if(!/\b10\.\d{4,9}\/(?:[-._;()/:a-z0-9]*[-/])?$/i.test(line)||/^10\.\d{4,9}\//.test(token))return "";
 return /^[a-z0-9]/i.test(token)&&(/\d/.test(token)||/^[a-z]+[.;]?$/i.test(next))?token:"";
}
