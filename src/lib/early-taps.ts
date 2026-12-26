/**
 * A page can be read a moment before its buttons work, longer on a slow phone.
 * This remembers a tap made in that gap and carries it out once React has taken over the button.
 * It also remembers typing: when React takes over a box it can empty it, or keep the text without noticing it, so what was typed is entered again.
 * It is a fixed text with no outside input. If React ever changes how it marks elements, taps simply behave as they would without it.
 */
export const EARLY_TAPS = `(function(){
var live=function(b){for(var k in b)if(k.indexOf("__reactProps")===0)return true;return false};
var held=null;
addEventListener("click",function(e){
  var b=e.target.closest&&e.target.closest("button[type=button]");
  if(!b||live(b))return;
  if(held===b)return;
  held=b;
  var end=Date.now()+15000,seen=0;
  (function wait(){
    if(held!==b||!b.isConnected||Date.now()>end){if(held===b)held=null;return}
    if(live(b)&&++seen>1){held=null;b.click();return}
    setTimeout(wait,40);
  })();
},true);
var typed=new Map();
addEventListener("input",function(e){
  var t=e.target;
  if(!t.matches||!t.matches("textarea,input:not([type=file],[type=radio],[type=checkbox])"))return;
  if(typed.has(t)){typed.set(t,t.value);return}
  if(live(t))return;
  typed.set(t,t.value);
  var end=Date.now()+15000,first=t.defaultValue;
  (function wait(){
    if(!t.isConnected||Date.now()>end){typed.delete(t);return}
    if(!live(t)){setTimeout(wait,20);return}
    setTimeout(function(){
      var v=typed.get(t);typed.delete(t);
      if(t.value!==v&&t.value!==first)return;
      t.value=first;
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(t),"value").set.call(t,v);
      t.dispatchEvent(new Event("input",{bubbles:true}));
    },0);
  })();
},true)})()`;
