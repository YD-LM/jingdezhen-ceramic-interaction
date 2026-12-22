const scrollSpace = document.querySelector('#scroll-space');
const world = document.querySelector('.world');
const scenes = [...document.querySelectorAll('.scene')];
const imagePlanes = [...document.querySelectorAll('.image-plane')];
const pageButtons = [...document.querySelectorAll('[data-go]')];
const navButtons = [...document.querySelectorAll('.site-nav button')];
const progressFill = document.querySelector('.progress-fill');
const progressCurrent = document.querySelector('.progress-current');
const artDialog = document.querySelector('.art-dialog');
const endingEnter = document.querySelector('.ending-enter');
const dialogImage = artDialog.querySelector('img');
const dialogTitle = artDialog.querySelector('strong');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let target = 0;
let position = 0;
let frameRequested = false;
let endingReadyAt = 0;
let enteringMainSite = false;

/** 将滚动进度限制在有效范围内。 */
function clamp(value) {
  return Math.max(0, Math.min(1, value));
}

/** 读取纵向滚动对应的长卷进度。 */
function getProgress() {
  return clamp(scrollY / Math.max(1, scrollSpace.offsetHeight - innerHeight));
}

/** 根据进度更新横向位置、景深和阅读提示。 */
function render(progress) {
  const width = innerWidth;
  const screenPosition = progress * (scenes.length - 1);
  world.style.transform = 'translate3d(' + (-screenPosition * width) + 'px,0,0)';

  imagePlanes.forEach((plane) => {
    const sceneIndex = Number(plane.closest('.scene').dataset.scene);
    const local = screenPosition - sceneIndex;
    const depth = Number(plane.dataset.depth);
    const drift = Math.max(-1.2, Math.min(1.2, local)) * depth * width;
    const rotation = plane.closest('.scene--blue') ? local * depth * 1.4 : 0;
    plane.style.transform = 'translate3d(' + (-drift) + 'px,0,0) rotate(' + rotation + 'deg)';
  });

  const sceneIndex = Math.min(scenes.length - 1, Math.max(0, Math.round(screenPosition)));
  scenes.forEach((scene, index) => scene.classList.toggle('is-current', index === sceneIndex));
  navButtons.forEach((button, index) => button.classList.toggle('is-active', index === sceneIndex));
  progressFill.style.width = (progress * 100) + '%';
  progressCurrent.textContent = String(sceneIndex + 1).padStart(2, '0');
  document.body.classList.toggle('theme-dark', screenPosition >= 3.62 && screenPosition <= 4.55);
}

/** 用少量惯性让长卷跟随滚动；静止时停止更新。 */
function animate() {
  const next = position + (target - position) * (reducedMotion.matches ? 1 : .13);
  position = Math.abs(next - target) < .0001 ? target : next;
  render(position);
  if (position !== target) requestAnimationFrame(animate);
  else frameRequested = false;
}

/** 按需启动动画帧，避免空闲时持续计算。 */
function requestFrame() {
  target = getProgress();
  if (target >= .999) {
    if (!endingReadyAt) endingReadyAt = performance.now();
  } else {
    endingReadyAt = 0;
  }
  if (!frameRequested) {
    frameRequested = true;
    requestAnimationFrame(animate);
  }
}

/** 到达末屏并停留片刻后，继续向下滚动进入主站。 */
function enterAfterEnding(event) {
  if (!enteringMainSite && event.deltaY > 0 && endingReadyAt && performance.now() - endingReadyAt > 900 && position >= .995 && !artDialog.open) {
    enteringMainSite = true;
    location.assign(endingEnter.href);
  }
}

/** 导航到画廊的指定位置。@param {MouseEvent} event 点击事件。 */
function goToScene(event) {
  const destination = Number(event.currentTarget.dataset.go);
  const range = scrollSpace.offsetHeight - innerHeight;
  scrollTo({top: range * destination / (scenes.length - 1), behavior: reducedMotion.matches ? 'instant' : 'smooth'});
}

/** 显示未裁切的原画，供用户细看素材自身。@param {MouseEvent} event 点击事件。 */
function openArtwork(event) {
  const image = event.currentTarget.querySelector('img');
  dialogImage.src = image.currentSrc;
  dialogImage.alt = image.alt;
  dialogTitle.textContent = image.alt;
  artDialog.showModal();
}

/** 点击遮罩的空白处时返回长卷。@param {MouseEvent} event 点击事件。 */
function closeOnBackdrop(event) {
  if (event.target === artDialog) artDialog.close();
}

pageButtons.forEach((button) => button.addEventListener('click', goToScene));
imagePlanes.forEach((plane) => plane.addEventListener('click', openArtwork));
artDialog.querySelector('.dialog-close').addEventListener('click', () => artDialog.close());
artDialog.addEventListener('click', closeOnBackdrop);
document.querySelector('.wordmark').addEventListener('click', (event) => {
  event.preventDefault();
  scrollTo({top: 0, behavior: reducedMotion.matches ? 'instant' : 'smooth'});
});
addEventListener('scroll', requestFrame, {passive: true});
addEventListener('wheel', enterAfterEnding, {passive: true});
addEventListener('resize', requestFrame);
target = getProgress();
position = target;
if (target >= .999) endingReadyAt = performance.now();
render(position);
