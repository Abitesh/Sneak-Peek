/** Narrow opt-in for an explicitly named, literal endpoint. No inference from
 * arbitrary slashes, debugging questions, or historical design decisions. */
export function explicitProjectFlowTarget(query:string):string|undefined {
  const text=query.trim().replace(/[?.!]+$/, '').replace(/\s+/g,' ');
  const match=text.match(/^(?:please )?(?:explain|describe|show|walk me through) (?:the )?(?:request |implementation |end[- ]to[- ]end )?flow (?:for|of) (?:(GET|POST|PUT|PATCH|DELETE) )?`?(\/[A-Za-z0-9/_-]+)`?(?: endpoint)?$/i);
  if(!match||match[2].length>120)return;
  return `${match[1]?.toUpperCase()??'*'} ${match[2]}`;
}
export function validProjectFlowTarget(target:string):boolean {
  return /^(?:GET|POST|PUT|PATCH|DELETE|\*) \/[A-Za-z0-9/_-]{1,119}$/.test(target);
}
