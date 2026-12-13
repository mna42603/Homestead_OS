'use strict';
// Presentation only: the terrain mesh and all GIS coordinates remain unchanged.
const themes={real:{bg:0x26382e,ground:0xffffff,tree:0xffffff,wood:0xffffff,water:0xffffff,line:0xfff1c9,border:0xffd06d,wall:0x727674,roof:0x484e50,trim:0xc6c6bd,sky:0xffffff,ambient:0x526449},greek:{bg:0xb7cbd5,ground:0xbca36f,tree:0xa6ac68,wood:0xc0a27e,water:0x76d9f1,line:0xffedc5,border:0xe9bc6f,wall:0xf2e6ce,roof:0xb56b49,trim:0xfff0d5,sky:0xffefcf,ambient:0xa29b7b},fantasy:{bg:0x2c4940,ground:0x839052,tree:0x9cbb75,wood:0xb68d54,water:0x95d4ba,line:0xd8d0a2,border:0xe9cb78,wall:0x8a8066,roof:0x385243,trim:0xa99972,sky:0xffdfa3,ambient:0x42644d},future:{bg:0x839aab,ground:0x8ca8b3,tree:0x8eddd4,wood:0x92b9c5,water:0x46dafa,line:0xe5faff,border:0x94efff,wall:0xb6c9d4,roof:0x445e74,trim:0x8af1ff,sky:0xe8f6ff,ambient:0x688398},tron:{bg:0x040d19,ground:0x101c2a,tree:0x23c4ff,wood:0x23bfff,water:0x21eaff,line:0x2ccfff,border:0xffa738,wall:0x142d40,roof:0x0c1928,trim:0x21eaff,sky:0x69dfff,ambient:0x14273e}};
Object.assign(themes,{
 asia:{...themes.greek,bg:0xe7d9b8,tree:0x65735d,wood:0x53463a,water:0x7e9997,line:0x71634c,border:0x463b2e,wall:0xc3b395,roof:0x776c58,trim:0x51463a,sky:0xffffff,ambient:0xa69d87},
 greek:{...themes.greek,bg:0xebd29a,line:0x92734d,border:0x694326,water:0x78959b,wall:0xe1c48e,roof:0x97724d,trim:0x6b4a2b},
 fantasy:{...themes.fantasy,bg:0xe0c796,line:0x8b714e,border:0x493421,water:0x819b92,wall:0xc4a67c,roof:0x796047,trim:0x493421}
});
let worldTextures=new Map(),styleGround=null,gridOverlay=null,homeGroup=null,homeRect=null,homePlacing=false,homeClicks=[],footprints=[],candidateGroup=null;
const theme=()=>themes[$('theme').value]||themes.real;
// Separate world materials: no original satellite RGB texture is displayed in any fantasy world.
const worldDesign={
 asia:{description:'East Asian • aged illustrated parchment, dense ink-wash trees, engraved terrain and original artwork frame.',light:1,sun:.4,tree:[0x65735d],bark:[0x53463a]},
 greek:{description:'Ancient Greek • golden parchment, detailed ink woodland, Greek-key framing and quill labels.',grass:0xc8af69,wood:0x78824b,stone:0xe4d1ac,soil:0xb99158,water:0x69bfc8,high:0xe9d7b1,roughness:1,metalness:0,tree:[0x82925c,0x9ba96c,0x647a49,0xadb47c],bark:[0x8a795f,0xa39477],light:1.05,sun:.85},
 fantasy:{description:'Middle-earth • illuminated manuscript frame, richly inked woodland, shaded hills and storybook lettering.',grass:0x81a649,wood:0x294a2b,stone:0x9b9c83,soil:0x9b8056,water:0x548d80,high:0x9aab70,roughness:1,metalness:0,tree:[0x284e2b,0x426c34,0x688e3d,0x8e9b4e],bark:[0x62432f,0x846044],light:.85,sun:.9},
 future:{description:'High-tech • pearl-white terrain, graphite forests, cyan water and a precision grid.',grass:0xc3d1d4,wood:0x55727b,stone:0xe5edf1,soil:0x829aa9,water:0x36baca,high:0xf1f6f8,roughness:.61,metalness:.12,tree:[0x478f9d,0x73c1c6,0xa5e2e4,0x3f758b],bark:[0x879baa,0xb7c8d3],light:1.05,sun:.7},
 tron:{description:'Tron • dark digital terrain, luminous cyan grid and flowing neon water.',light:.9,sun:.55},
 real:{description:'Real-world surface • original aerial photography or elevation colors.',light:.9,sun:.55}
};
