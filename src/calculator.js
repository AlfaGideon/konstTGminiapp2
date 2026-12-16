// Tiny arithmetic grammar, no eval, identifiers, property access or function calls.
export function calculateExpression(input){
  if(typeof input!=='string'||input.length>200||!/^[\d\s.+*/()\-]+$/.test(input))throw Error('Допустимы только числа и + − × ÷');
  let p=0,depth=0;const skip=()=>{while(/\s/.test(input[p]||'\0'))p++;};
  function atom(){skip();if(++depth>30)throw Error('Слишком сложное выражение');let v;if(input[p]==='('){p++;v=expr();skip();if(input[p++]!==')')throw Error('Закройте скобку');}else if(input[p]==='-'||input[p]==='+'){const sign=input[p++]==='-'?-1:1;v=sign*atom();}else{const match=/^(?:\d+\.?\d*|\.\d+)/.exec(input.slice(p));if(!match)throw Error('Ожидается число');p+=match[0].length;v=Number(match[0]);}depth--;return v;}
  function term(){let v=atom();while(true){skip();const op=input[p];if(op!=='*'&&op!=='/')return v;p++;const n=atom();v=op==='*'?v*n:v/n;}}
  function expr(){let v=term();while(true){skip();const op=input[p];if(op!=='+'&&op!=='-')return v;p++;const n=term();v=op==='+'?v+n:v-n;}}
  const answer=expr();skip();if(p!==input.length||!Number.isFinite(answer))throw Error('Некорректное выражение');return answer;
}
