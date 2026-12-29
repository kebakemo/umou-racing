import "./touge.js";

export const corkscrewProgress = {
  get corkscrewClosestIdx() { return corkscrewClosestIdx; }, set corkscrewClosestIdx(value) { corkscrewClosestIdx = value; },
  get corkscrewBuilt() { return corkscrewBuilt; }, set corkscrewBuilt(value) { corkscrewBuilt = value; },
};

const corkscrewNodes = [];
      let corkscrewClosestIdx = 0;
      let corkscrewBuilt = false;


      // ---- WIP Original Circuit (Trial Mountain-inspired width, build-in-progress) ----

export { corkscrewNodes, corkscrewClosestIdx, corkscrewBuilt };
