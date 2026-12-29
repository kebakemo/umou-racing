// Skip embedded coordinate and texture data while scanning UI templates.
module.exports = {
  content: {
    files: ['./index.html','./js/**/*.js','./tests/physics.js'],
    transform: { js: s => s.split('\n').filter(line=>line.length<2400 || line.includes('class=')).join('\n') }
  }
};
