/** Local, explainable coaching cues. Presence of a term is not correctness evidence. */
export interface PracticeCue { label:string; status:'mentioned'|'not-detected'; suggestion:string }
export interface PracticeCoaching { wordCount:number; cues:PracticeCue[]; followUp:string; note:string }
const reason=/\b(?:because|therefore|since|trade[- ]?off|reason|so that|depends)\b/i;
const example=/\b(?:example|for instance|such as|scenario|test case|e\.g\.)\b/i;
const edge=/\b(?:edge case|empty|duplicate|overflow|failure|boundary|invalid|timeout|risk|limitation)\b/i;
const complexity=/\b(?:time complexity|space complexity|runtime|auxiliary space|big[- ]?o)\b|\bO\s*\(/i;
const evidence=/\b(?:file|function|class|module|commit|test|measurement|benchmark|log|documentation|evidence)\b/i;
const outcome=/\b(?:result|outcome|learned|measured|improved|resolved|feedback)\b/i;
const comparison=/\b(?:whereas|while|unlike|versus|both|difference|compared)\b/i;
type Rule=[string,RegExp,string,string];
const reasoning:Rule=['Reasoning',reason,'Explain why your approach works or when it is appropriate.','Why is that approach appropriate, and when would you choose another one?'];
const examples:Rule=['Concrete example',example,'Add a small example that demonstrates your answer.','Can you walk through a concrete example of your answer?'];
const edges:Rule=['Boundary conditions',edge,'Consider an edge case or failure mode.','What boundary case or failure mode should your approach handle, and how?'];
const performance:Rule=['Complexity',complexity,'State and justify time and auxiliary space complexity.','What are the time and auxiliary space complexities, and why?'];
const source:Rule=['Evidence reference',evidence,'Identify the source or test supporting your claim; a mention is not verification.','Which specific source or test supports that claim, and what remains unverified?'];
const results:Rule=['Outcome and reflection',outcome,'State the observed outcome and what you learned without inventing a metric.','What was the observed outcome, and what would you do differently?'];
const compare:Rule=['Comparison',comparison,'Contrast the concepts on the same dimension.','What is the most important difference, and how does it affect a real use case?'];
export function coachPractice(category:string,question:string,answer:string):PracticeCoaching {
 const text=answer.trim(); const count=text?text.split(/\s+/).length:0;
 const rules:Rule[]=category==='coding'?[performance,edges,reasoning,examples]:category==='system_design'?[reasoning,edges,examples]:category==='projects'?[source,reasoning,edges]:category==='behavioral'||category==='resume'?[results,source,examples]:/\b(?:compare|difference|versus)\b/i.test(question)?[compare,examples,reasoning]:[reasoning,examples,edges];
 const cues=rules.map(([label,pattern,suggestion])=>({label,status:pattern.test(text)?'mentioned' as const:'not-detected' as const,suggestion}));
 const missing=cues.findIndex(c=>c.status==='not-detected');
 return {wordCount:count,cues,followUp:!text?'':missing>=0?rules[missing][3]:'Can you test your explanation against a counterexample or alternative, and explain what would change?',note:'Local wording cues only; not a correctness score, code execution, or verification of claims. A mentioned cue may still be incorrect.'};
}

/** Hold the result until canonical finalization and request ownership both succeed. */
export async function finishPracticeFeedback<T>(execution:{stream:AsyncIterable<string>;result:Promise<{finalAnswer:{text:string;completed:boolean}|null}>;finalize(text:string,current:()=>boolean):Promise<string|null>},current:()=>boolean,abort:()=>void,commit:(text:string)=>T):Promise<T>{
 void execution.result.catch(()=>undefined);
 let result='';
 const cancelled=()=>new Error('Feedback cancelled. Your saved answer is unchanged.');
 if(!current())throw cancelled();
 for await(const token of execution.stream){if(!current())throw cancelled();result+=token;if(result.length>32000){abort();throw new Error('Feedback exceeded its size limit.');}}
 const settled=await execution.result;
 if(!current())throw cancelled();
 if(!settled.finalAnswer?.completed)throw new Error('The selected model could not complete feedback. Your saved answer is unchanged.');
 const final=await execution.finalize(settled.finalAnswer.text??result,current);
 if(!current()||!final?.trim())throw cancelled();
 if(final.length>32000)throw new Error('Feedback exceeded its size limit.');
 return commit(final);
}
