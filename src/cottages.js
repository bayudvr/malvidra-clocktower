import {ChannelType} from 'discord.js';

// Only IDs recorded by cottageFor are managed. Never discover deletion targets by name.
export async function clearCottages(guild,cfg){
  const ids=new Set(Object.values(cfg.cottages??{}));
  let deleted=0,skipped=0;
  const occupied=id=>[...guild.voiceStates.cache.values()].some(state=>state.channelId===id);
  const busy=[...ids].filter(id=>id!==cfg.square&&occupied(id)&&guild.channels.cache?.get(id)?.parentId===cfg.nightCategory);
  if(busy.length)throw Error('Kosongkan cottage '+busy.map(id=>'<#'+id+'>').join(', ')+' lalu ulangi reset.');
  for(const id of ids){
    try{
      const channel=await guild.channels.fetch(id,{force:true});
      if(!channel)continue;
      if(channel.id!==id||id===cfg.square||channel.type!==ChannelType.GuildVoice||channel.parentId!==cfg.nightCategory){
        skipped++;
        continue;
      }
      if(occupied(id))throw Error('Cottage baru saja terisi.');
      await channel.delete('MALVIDRA · game berakhir');
      deleted++;
    }catch(error){
      // A previous reset may have already deleted this channel before a later failure.
      if(error.code===10003)continue;
      throw Error('Reset belum selesai. Kosongkan cottage dan periksa izin Manage Channels di <#'+id+'> lalu ulangi reset.');
    }
  }
  return {deleted,skipped};
}
