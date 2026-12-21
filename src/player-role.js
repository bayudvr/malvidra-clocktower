import {PermissionFlagsBits as P} from 'discord.js';
import {changeSignup} from './lobby.js';

function checkRole(role){
  if(!role||role.managed||!role.editable)throw Error('Pastikan role Player tersedia di bawah role bot dan bot punya Manage Roles.');
  if(role.permissions.any([P.Administrator,P.ManageGuild,P.ManageRoles,P.ManageChannels,P.BanMembers,P.KickMembers,P.ModerateMembers,P.ManageWebhooks,P.ManageMessages,P.MoveMembers,P.MuteMembers,P.DeafenMembers]))
    throw Error('Gunakan role Player biasa tanpa izin pengelolaan atau moderasi.');
}

// A role previously configured only as a filter is not a grant of permission to assign it.
export function authorizePlayerRole(i,role){
  if(!role)return false;
  if(!i.member.permissions.has(P.ManageRoles)||(
    i.guild.ownerId!==i.user.id&&i.member.roles.highest.comparePositionTo(role)<=0))return false;
  checkRole(role);
  return true;
}

async function removeOwned(guild,roleId,userId){
  try{
    const member=await guild.members.fetch({user:userId,force:true});
    if(member.roles.cache.has(roleId))await member.roles.remove(roleId,'MALVIDRA · keluar dari game');
  }catch(err){
    if(![10007,10011].includes(err.code))throw err;
  }
}

export async function signupWithRole(guild,cfg,id,user,join,isST,save){
  const next=changeSignup(cfg,id,user,join,isST);
  if(!cfg.playerRole||!cfg.autoPlayerRole){save(next);return next;}
  // Catat pemain yang menerima role dari bot agar role yang sudah dimiliki tetap aman saat Leave atau reset.
  const owned=new Set(cfg.lobby.granted??[]);
  let added=false;
  if(join){
    const role=await guild.roles.fetch(cfg.playerRole,{force:true});
    checkRole(role);
    const member=await guild.members.fetch({user:user.id,force:true});
    if(!member.roles.cache.has(role.id)){
      await member.roles.add(role.id,'MALVIDRA · bergabung ke game');
      owned.add(user.id);
      added=true;
    }
  }else if(owned.has(user.id)){
    await removeOwned(guild,cfg.playerRole,user.id);
    owned.delete(user.id);
  }
  next.lobby.granted=[...owned];
  // Jika simpan gagal sesudah pemberian role, lepaskan role yang baru diberikan.
  try{save(next);}
  catch(err){
    if(added)await removeOwned(guild,cfg.playerRole,user.id);
    throw err;
  }
  return next;
}

export async function clearGrantedRoles(guild,cfg){
  if(!cfg.playerRole||!cfg.lobby?.granted?.length)return;
  const failures=[];
  for(const id of cfg.lobby.granted){
    try{await removeOwned(guild,cfg.playerRole,id);}
    catch{failures.push('<@'+id+'>');}
  }
  if(failures.length)throw Error('Reset belum selesai. Gagal melepas role Player untuk '+failures.join(', ')+'. Periksa izin bot lalu ulangi reset.');
}
