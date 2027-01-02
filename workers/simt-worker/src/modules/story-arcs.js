import { SimError } from '../core/state.js';
import { payLiquid } from '../core/ledger.js';
import { hash32 } from './skills/catalog.js';
import { grantSealDrop } from './skills/support-seals.js';

const chapter = (titleVi, promptVi) => Object.freeze({ titleVi, promptVi });
const arc = (id, titleVi, factionVi, chapters) => Object.freeze({ id, titleVi, factionVi, chapters: Object.freeze(chapters) });

export const STORY_ARCS = Object.freeze([
  arc('sword_tomb', 'Kiếm Trủng Bách Niên', 'Vạn Kiếm Sơn Trang', [
    chapter('Cửa đá khai mở', 'Wandering Legend Kiếm Khách Vô Danh để lại một đường kiếm dẫn vào Kiếm Trủng; Vạn Kiếm Sơn Trang mời ngươi phân xử di ngôn.'),
    chapter('Bia kiếm vô chủ', 'Đệ tử các phái tranh đoạt kiếm bia cổ. Hãy chọn giữ trật tự, đoạt lấy cơ duyên, hay tìm một lối đi riêng.'),
    chapter('Kiếm linh thức tỉnh', 'Kiếm linh nhận ra dấu ấn của Wandering Legend và thử lòng người kế thừa giữa tầng mộ sâu.'),
    chapter('Giao ước dưới vực', 'Một minh ước cũ giữa Vạn Kiếm Sơn Trang và tàn kiếm sắp bị phá vỡ; lựa chọn của ngươi định đoạt kết cục.'),
    chapter('Trăm năm quy kiếm', 'Wandering Legend hiện thân nơi kiếm tâm. Khép lại tranh chấp và quyết định vận mệnh Kiếm Trủng.'),
  ]),
  arc('blood_moon_palace', 'Huyết Nguyệt Cổ Điện', 'Huyết Nguyệt Giáo', [
    chapter('Ánh trăng đỏ', 'Wandering Legend Huyết Nguyệt Nữ Quân gọi tên người mang mệnh cách lạ đến trước cổ điện.'),
    chapter('Hành lang tế nguyệt', 'Huyết Nguyệt Giáo chia rẽ trước nghi thức cổ; ngươi có thể điều đình, chiếm quyền, hoặc phá lệ.'),
    chapter('Gương soi nghiệp cũ', 'Cổ kính phơi bày món nợ giữa giáo chúng và một Wandering Legend đã mất tích.'),
    chapter('Đài tế giữa mây', 'Các trưởng lão đối đầu khi huyết nguyệt lên đỉnh. Chọn cách giải quyết lời thề truyền đời.'),
    chapter('Điện cổ khép cửa', 'Bí mật của Huyết Nguyệt Nữ Quân được hé lộ; quyết định ai sẽ canh giữ cổ điện.'),
  ]),
  arc('alchemy_schism', 'Đan Tông Nội Loạn', 'Thái Hư Đan Tông', [
    chapter('Lò đan tắt lửa', 'Wandering Legend Đan Hà Tử để lại phương phổ bị chia đôi, khiến Thái Hư Đan Tông rúng động.'),
    chapter('Hai đường đan đạo', 'Trưởng lão tranh luận về phương pháp luyện đan và quyền gìn giữ di sản của Đan Hà Tử.'),
    chapter('Dược viên phong ấn', 'Một linh dược cổ phản ứng với phương phổ; ngươi phải chọn người được tiếp cận dược viên.'),
    chapter('Đan hỏa thử tâm', 'Đệ tử hai phe cùng bước vào lò thử luyện, nơi Wandering Legend từng để lại lời cảnh tỉnh.'),
    chapter('Hợp đan định tông', 'Nội loạn đi đến hồi kết. Hãy định hình con đường mới cho Thái Hư Đan Tông.'),
  ]),
  arc('thunder_sea_secret', 'Lôi Hải Bí Cảnh', 'Tử Tiêu Lôi Tông', [
    chapter('Thuyền vào lôi vụ', 'Wandering Legend Lôi Hải Tán Nhân đánh dấu hải đồ dẫn đến bí cảnh giữa biển sấm.'),
    chapter('Đảo đá chuyển dời', 'Đệ tử Tử Tiêu Lôi Tông mắc kẹt giữa những hòn đảo đổi chỗ theo từng đợt lôi triều.'),
    chapter('Cột lôi cổ', 'Dấu tích của Lôi Hải Tán Nhân hé lộ một trận pháp đang hút linh khí của cả vùng biển.'),
    chapter('Tâm hải đối chứng', 'Một đồng hành che giấu thân phận thật. Ngươi chọn tin lời họ, ép họ khai rõ, hay tự phá trận.'),
    chapter('Bí cảnh tan sấm', 'Wandering Legend để lại cơ duyên cuối cùng; quyết định cách Tử Tiêu Lôi Tông bảo vệ hải vực.'),
  ]),
  arc('heavenly_samsara', 'Thiên Đạo Luân Hồi Ấn', 'Luân Hồi Đạo Minh', [
    chapter('Dấu ấn trở lại', 'Wandering Legend Luân Hồi Khách mang tin Thiên Đạo Luân Hồi Ấn tái xuất tại cổ đàn.'),
    chapter('Ký ức tiền thân', 'Luân Hồi Đạo Minh phát hiện những ký ức không thuộc về kiếp này trong hàng ngũ môn đồ.'),
    chapter('Ba lời thệ nguyện', 'Một Wandering Legend trao ba lời thệ: giữ nhân quả, bẻ nhân quả, hoặc tìm lối vượt ngoài.'),
    chapter('Cầu nối luân hồi', 'Cổ đàn mở lối đến kiếp trước, nhưng mỗi phe muốn dùng cánh cửa cho mục đích riêng.'),
    chapter('Ấn định thiên cơ', 'Đối diện Luân Hồi Khách, ngươi quyết định Thiên Đạo Luân Hồi Ấn sẽ thuộc về ai.'),
  ]),
]);

const ARC_BY_ID = new Map(STORY_ARCS.map((entry) => [entry.id, entry]));
const BRANCHES = Object.freeze({
  righteous: Object.freeze({ labelVi: 'Chính Đạo', hintVi: 'Giữ lời thề và bảo vệ người vô tội.' }),
  demonic: Object.freeze({ labelVi: 'Ma Đạo', hintVi: 'Đoạt lấy cơ duyên bằng ý chí sắt đá.' }),
  free: Object.freeze({ labelVi: 'Tiêu Dao', hintVi: 'Tự chọn con đường ngoài khuôn phép.' }),
});
const readProgress = (state, id) => state?.storyArcs?.[id] ?? { chapter: 0, completed: false, lastBranch: null };

export function getStoryArcsView(state) {
  return STORY_ARCS.map((entry) => {
    const progress = readProgress(state, entry.id);
    const chapterIndex = Math.max(0, Math.min(4, Math.trunc(Number(progress.chapter) || 0)));
    const current = entry.chapters[chapterIndex];
    return {
      id: entry.id,
      titleVi: entry.titleVi,
      factionVi: entry.factionVi,
      chapter: progress.completed ? 5 : chapterIndex + 1,
      totalChapters: 5,
      completed: Boolean(progress.completed),
      lastBranch: progress.lastBranch ?? null,
      currentTitleVi: current.titleVi,
      promptVi: current.promptVi,
      choices: Object.entries(BRANCHES).map(([branch, choice]) => ({ branch, labelVi: choice.labelVi, hintVi: choice.hintVi })),
    };
  });
}

function parse(commandId) {
  const match = /^story:advance:([a-z0-9_]+):(righteous|demonic|free)$/.exec(String(commandId ?? ''));
  if (!match || !ARC_BY_ID.has(match[1])) throw new SimError('story.command', 'Lệnh chương truyện không hợp lệ.');
  return { arc: ARC_BY_ID.get(match[1]), branch: match[2] };
}

export function previewStoryCommand(state, commandId) {
  const { arc: entry, branch } = parse(commandId);
  const progress = readProgress(state, entry.id);
  if (progress.completed) throw new SimError('story.completed', 'Mạch truyện này đã hoàn tất.');
  const current = entry.chapters[Math.max(0, Math.min(4, Math.trunc(Number(progress.chapter) || 0)))];
  return `${entry.titleVi} · ${current.titleVi} · ${BRANCHES[branch].labelVi}`;
}

export function executeStoryCommand(state, commandId) {
  const { arc: entry, branch } = parse(commandId);
  const stories = state.storyArcs ?? (state.storyArcs = {});
  const progress = stories[entry.id] ?? (stories[entry.id] = { chapter: 0, completed: false, lastBranch: null });
  if (progress.completed) throw new SimError('story.completed', 'Mạch truyện này đã hoàn tất.');
  const player = state.player ?? (state.player = {});
  const cultivation = state.cultivation ?? (state.cultivation = {});
  const rewards = {
    righteous: { cash: 80, exp: 12 },
    demonic: { cash: 120, exp: 20 },
    free: { cash: 95, exp: 15 },
  }[branch];
  payLiquid(state, rewards.cash, 'STORY.ARC', `Cơ duyên ${entry.titleVi}`, 'story_arcs');
  cultivation.cultivationExp = (Number(cultivation.cultivationExp) || 0) + rewards.exp;
  if (branch === 'righteous') {
    player.heartDemonTension = Math.max(0, (Number(player.heartDemonTension ?? cultivation.heartDemon) || 0) - 5);
    player.karma = (Number(player.karma ?? cultivation.karma) || 0) + 10;
  } else if (branch === 'demonic') {
    player.heartDemonTension = (Number(player.heartDemonTension ?? cultivation.heartDemon) || 0) + 12;
    player.karma = (Number(player.karma ?? cultivation.karma) || 0) - 10;
  } else {
    cultivation.spiritQi = Math.max(0, Math.min(Number(cultivation.maxQi) || 300, (Number(cultivation.spiritQi) || 0) + 4));
    const workshop = player.workshop ?? (player.workshop = {});
    workshop.artifactEssence = (Number(workshop.artifactEssence) || 0) + 2;
  }
  progress.chapter = (Math.trunc(Number(progress.chapter) || 0)) + 1;
  progress.lastBranch = branch;
  const completed = progress.chapter >= 5;
  if (completed) {
    progress.chapter = 5;
    progress.completed = true;
    const seed = `${state?.meta?.seed ?? 1}:story:${entry.id}:${hash32(`${entry.id}:${branch}:${state?.clock?.dayIndex ?? 0}`)}`;
    progress.sealDrop = grantSealDrop(state, seed, { rarity: 'ancient', isBoss: true });
    cultivation.cultivationExp += 45;
  }
  return { message: completed ? `Đã khép lại ${entry.titleVi} và nhận Ấn cổ.` : `Đã mở chương ${progress.chapter} của ${entry.titleVi}.`, daysAdvanced: 1 };
}
