/**
 * A page can be read a moment before its buttons work, longer on a slow phone.
 * This remembers a tap made in that gap and carries it out once React has taken over the button.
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
},true)})()`;
